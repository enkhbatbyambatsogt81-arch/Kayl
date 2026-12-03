"""Планк (plank, 3.5): хугацаа барих дасгал.

Камер хажуу талаас харсан байх шаардлагатай. Тохой (эсвэл тэнийлгэсэн гар) дээрээ тулсан аль ч планк болно.
Давталтын оронд байрлалаа барьсан БҮТЭН СЕКУНД бүрийг нэг «давталт» (RepResult) болгоно. Ингэснээр сет, зорилго,
амралт, дүн, түүх, CSV лог зэрэг бусад бүх зүйл өөрчлөлтгүй ажиллана: зорилго = секунд, «зөв давталт» = зөв
хэлбэртэй барьсан секунд.

Гол өнцөг: биеийн шугам (мөр-хонго-шагай), 180° = төгс шулуун.
Шалгах алдаа (секунд бүрт):
  * бэлхүүс унжсан (хонго мөр-шагайн шугамаас доор)
  * бөгс өргөгдсөн (хонго шугамаас дээр)
  * өвдөг нугалсан / өвдгөөрөө тулсан (хонго-өвдөг-шагай < min_knee_angle)
Байрлалаас гарвал (бие босоо, гар мөрнөөс доош тулаагүй, хонго шалан дээр, өвдөг дээрээ суусан) секунд тоологдохгүй.
"""

from __future__ import annotations

import numpy as np

from ..config import CommonConfig, PlankConfig
from ..geometry import angle_3pt, angle_from_horizontal, signed_side_of_line
from .base import ExerciseAnalyzer, RepResult


class HoldTimer:
    """Планкийн «тоолуур»: RepCounter-тэй ижил интерфейс (state, in_rep, ready, started_at, top, depth, reset).

    idle -> hold (бие шулуун) <-> break (хэлбэр алдагдсан). Байрлалаас гарвал анализатор reset() дуудна.
    Байрлалд байх үед кадр бүрт update() дуудна; бүтэн секунд болох бүрт dict(start, end) буцаана.
    """

    depth = None   # гүний босго байхгүй (UI-ийн гүний самбар үүгээр планкийг танина)

    def __init__(self, top):
        self.top = top
        self.reset()

    def reset(self):
        self.state = "idle"
        self.started_at = None   # одоогийн (дуусаагүй) секунд эхэлсэн агшин

    @property
    def in_rep(self):
        return self.state != "idle"

    @property
    def ready(self):
        return self.state == "hold"

    def restart(self, t):
        """Дасгалын шат эхлэхэд: эхний секундийг яг энэ агшнаас тоолно."""
        if self.in_rep:
            self.started_at = t

    def update(self, t, form_ok):
        self.state = "hold" if form_ok else "break"
        if self.started_at is None:
            self.started_at = t
            return None
        if t - self.started_at < 1.0:
            return None
        start = self.started_at
        # Удаан кадр (жишээ нь 1.3 с завсар) байвал үлдсэн хугацааг дараагийн кадруудад нөхөж тоолно
        self.started_at = start + 1.0
        return dict(start=start, end=start + 1.0)


class PlankAnalyzer(ExerciseAnalyzer):
    name = "plank"
    hold = True
    key_joints = ("shoulder", "elbow", "hip", "knee", "ankle")

    REST_HYSTERESIS = 0.03   # «хэвтэж амарч байна» гэж үзсэний дараа хонго үүнээс илүү өндөрт гарвал л үргэлжилнэ

    def __init__(self, cfg: PlankConfig | None = None, common: CommonConfig | None = None):
        self._live = []
        self._sec_min = None   # одоогийн секундийн хамгийн муу (бага) биеийн шугам
        # Хонгоны өндрийг өөрөө тэгшитгэнэ: бусад шүүлтүүр «байрлалаас гарсан» бүрт шинээр эхэлдэг тул босгын
        # ойролцоо шуугианаас болж «амарч байна» / «барьж байна» хооронд анивчина.
        self._hip_ema = None
        self._resting = False
        super().__init__(cfg or PlankConfig(), common)

    @staticmethod
    def _make_counter(cfg):
        return HoldTimer(cfg.top_angle)

    @property
    def idle_message(self):
        """Бэлтгэлийн үед байрлалд орсон ч бие шулуун биш бол юуг засахыг шууд хэлнэ."""
        return self._live[0] if self._live else "plank_straighten"

    def on_start(self, t):
        self.counter.restart(t)
        self.rep_issues.clear()
        self._sec_min = None

    def measure(self, pose, side, view, in_rep):
        cfg = self.cfg
        if view == "front":
            return None, {}, {}, "turn_side"

        p = pose.img[:, :2]
        sh, el, wr = p[side["shoulder"]], p[side["elbow"]], p[side["wrist"]]
        hip, kn, ank, toe = p[side["hip"]], p[side["knee"]], p[side["ankle"]], p[side["foot"]]

        tilt = self.smooth("body_tilt", angle_from_horizontal(sh, ank), degrees=True)
        # Гар доошоо тулсан эсэх: мөр -> тохой вектор хэр босоо вэ (1 = яг доош). Шалан дээр хэвтэхэд ~0.
        arm = el - sh
        arm_down = float(arm[1] / (np.linalg.norm(arm) + 1e-6))
        # Хонго шалнаас хэр өндөр вэ: шал = хөлийн хуруу ба бугуйг холбосон шугам (утас бага зэрэг хазгай тавигдсан
        # ч зөв хэмжинэ), их биеийн уртаар нормчилсон. Шулуун планкт ~0.4, хэвтэх / тохой дээрээ түшихэд ~0.15.
        torso = float(np.linalg.norm(sh - hip)) + 1e-6
        floor_len = float(np.linalg.norm(wr - toe)) + 1e-6
        raw = -signed_side_of_line(hip, toe, wr) * floor_len / torso
        self._hip_ema = raw if self._hip_ema is None else 0.7 * self._hip_ema + 0.3 * raw
        self._resting = self._hip_ema < cfg.min_hip_height + (self.REST_HYSTERESIS if self._resting else 0.0)
        knee = self.smooth("knee", angle_3pt(hip, kn, ank), degrees=True)
        metrics = {"body_tilt": tilt, "arm_down": arm_down, "hip_height": self._hip_ema, "knee": knee}
        if tilt > cfg.max_body_tilt or arm_down < 0.5 or self._resting or knee < cfg.kneel_angle:
            return None, metrics, {}, "plank_get_in"

        raw_line = angle_3pt(sh, hip, ank)
        line = self.smooth("body_line", raw_line, degrees=True)
        side_of_line = self.smooth("hip_side", signed_side_of_line(hip, sh, ank))
        metrics["body_line"] = line

        issues = {}
        if knee < cfg.min_knee_angle:
            # Өвдөг нугарвал мөр-хонго-шагайн шугам ч муруйна: хамгийн гол шалтгааныг л хэлнэ
            issues["plank_knees"] = [side["knee"]]
        elif line < cfg.min_body_line:
            issues["plank_sag" if side_of_line > 0 else "plank_pike"] = [side["hip"]]
        return raw_line, metrics, issues, None

    def _advance(self, fb, angle, depth_angle, live, t):
        self._live = live
        form_ok = not [k for k in live if k not in self.warning_keys]
        if not self.counter.in_rep:
            self._sec_min = None   # байрлалд дахин орлоо: өмнөх тасарсан секундийн утгыг тооцохгүй
        self._sec_min = angle if self._sec_min is None else min(self._sec_min, angle)
        done = self.counter.update(t, form_ok)
        fb.state = self.counter.state
        if done is not None:
            issues = sorted(self.rep_issues)
            rep = RepResult(index=len(self.reps) + 1, correct=not issues, issues=issues,
                            min_angle=float(self._sec_min), start_time=done["start"], end_time=done["end"],
                            score=max(0, 100 - self.SCORE_ISSUE * len(issues)))
            self.reps.append(rep)
            fb.new_rep = rep
            self.rep_issues.clear()
            self._sec_min = None
        fb.reps, fb.correct_reps = len(self.reps), self.correct_reps
        fb.last_rep = self.reps[-1] if self.reps else None
        fb.live_issues = live
        if live:
            fb.message, fb.level = live[0], "warn"
        else:
            fb.message, fb.level = "plank_hold", "info"
        return fb

    def _update(self, pose, t):
        if pose is None:
            self._hip_ema, self._resting = None, False
        fb = super()._update(pose, t)
        if fb.main_angle is None:
            self._live = []
        return fb
