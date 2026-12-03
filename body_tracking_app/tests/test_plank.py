"""3.5: планк (хугацаа барих дасгал): секунд тоолох, хэлбэрийн алдаа, сет/амралт, утас ба компьютерын хувилбар.

Ажиллуулах:  python -m unittest discover -s tests -v
"""

import json
import os
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from form_checker import mobile  # noqa: E402
from form_checker.config import WorkoutConfig, exercise_config  # noqa: E402
from form_checker.exercises import create_analyzer  # noqa: E402
from form_checker.mobile import MobileSession  # noqa: E402
from form_checker.settings import load_settings  # noqa: E402
from form_checker.workout import Workout  # noqa: E402
from tools.synthetic import make_plank_sequence, plank_skeleton, project, squat_skeleton  # noqa: E402

SHORT = dict(ready_seconds=1.0, countdown_seconds=3.0)


def run(segments, cfg, seed=1, **kw):
    frames, labels = make_plank_sequence(segments, seed=seed, **kw)
    w = Workout(create_analyzer("plank"), cfg)
    views = [w.update(pose, t) for t, pose in frames]
    return w, views


def events(views):
    return [e for v in views for e in v.events]


def static(P, seconds, fps=30, seed=0, view="side"):
    rng = np.random.default_rng(seed)
    return [(k / fps, project(P, view, noise_px=1.5, rng=rng)) for k in range(int(seconds * fps))]


def posed(ankle, knee, hip, shoulder, elbow, wrist):
    """Планкийн загвар дээр үеүдийг (урагш, дээш метр) өөр байрлалд шилжүүлнэ: хэвтэх, тохой дээрээ түших г.м."""
    P = plank_skeleton()
    for (l, r), (x, y) in zip(((27, 28), (25, 26), (23, 24), (11, 12), (13, 14), (15, 16)),
                              (ankle, knee, hip, shoulder, elbow, wrist)):
        P[l, :2] = P[r, :2] = (x, y)
    P[29, :2] = P[30, :2] = (ankle[0] - 0.03, ankle[1] + 0.05)
    P[31, :2] = P[32, :2] = (ankle[0] + 0.04, max(0.0, ankle[1] - 0.06))
    P[:11, :2] = (shoulder[0] + 0.21, shoulder[1] + 0.02)
    return P


class PlankLogicTest(unittest.TestCase):
    def test_counts_seconds_and_marks_form_breaks(self):
        segs = [(6, None), (5, "plank_sag"), (5, None), (5, "plank_pike"), (5, None), (5, "plank_knees"), (4, None)]
        w, views = run(segs, WorkoutConfig(target_reps=0, sets=1, **SHORT))
        reps = w.reps
        # Бэлтгэл (1 с) + 3-2-1 (3 с)-ийн дараа «Эхэл!» (4.0 с)-ээс сүүлийн кадр (34.97 с) хүртэл 30 бүтэн секунд
        self.assertEqual(len(reps), 30)
        found = [k for k in ("plank_sag", "plank_pike", "plank_knees") if any(k in r.issues for r in reps)]
        self.assertEqual(found, ["plank_sag", "plank_pike", "plank_knees"])
        # Алдаа бүр ~5 секунд үргэлжилсэн: шилжилтийн хэсгийг тооцоод 4-7 секунд «алдаатай»
        for key in found:
            n = sum(key in r.issues for r in reps)
            self.assertTrue(4 <= n <= 7, (key, n))
        self.assertTrue(11 <= sum(r.correct for r in reps) <= 17)
        self.assertTrue(all(abs(r.duration - 1.0) < 1e-6 for r in reps))
        # Дуу секунд бүрт биш: зөвхөн хэлбэр алдагдах (bad) ба засагдах (good) агшинд
        ev = events(views)
        self.assertEqual((ev.count("bad"), ev.count("good")), (3, 3))
        s = w.summary()
        self.assertTrue(s["hold"])
        self.assertEqual(dict(s["issues"]).keys(), {"plank_sag", "plank_pike", "plank_knees"})

    def test_first_second_starts_at_go(self):
        w, views = run([(10, None)], WorkoutConfig(target_reps=0, sets=1, **SHORT))
        go = next(i for i, v in enumerate(views) if "go" in v.events)
        t_go = go / 30
        self.assertAlmostEqual(w.reps[0].start_time, t_go, delta=0.04)
        self.assertEqual(len(w.reps), int((10 * 30 - 1) / 30 - t_go))   # 3-2-1-ийн үеийн секунд орохгүй

    def test_target_seconds_finish_sets(self):
        cfg = WorkoutConfig(target_reps=5, sets=2, rest_seconds=2.0, **SHORT)
        w, views = run([(30, None)], cfg)
        self.assertEqual([len(s) for s in w.sets], [5, 5])
        ev = events(views)
        self.assertEqual((ev.count("set_done"), ev.count("done")), (1, 1))
        self.assertEqual(views[-1].phase, "done")
        self.assertIn("rest", [v.phase for v in views])

    def test_setup_waits_for_a_straight_body(self):
        # Бэлхүүс унжсан байрлалаас эхэлбэл тоолол эхлэхгүй, юуг засахыг хэлнэ
        w, views = run([(4, "plank_sag")], WorkoutConfig(target_reps=10, sets=1, **SHORT))
        self.assertEqual({v.phase for v in views}, {"setup"})
        self.assertIn("plank_sag", [v.message for v in views])

    def test_not_in_plank_position(self):
        # Эдгээрт секунд тоологдохгүй (амарч байна): босоо зогсох; шалан дээр хэвтэх (гар биеийн хажууд);
        # тохой дээрээ түшээд хонго шалан дээр («sphinx»); өвдөг, гар дээрээ тулах (дөрвөн хөллөх)
        lying = posed((0, 0.06), (0.43, 0.08), (0.88, 0.10), (1.40, 0.12), (1.11, 0.05), (0.84, 0.05))
        sphinx = posed((0, 0.06), (0.43, 0.07), (0.88, 0.10), (1.36, 0.30), (1.41, 0.03), (1.68, 0.03))
        kneeling = posed((0, 0.05), (0.40, 0.05), (0.40, 0.48), (0.90, 0.62), (0.90, 0.33), (0.90, 0.05))
        for name, P in (("standing", squat_skeleton(175, [], 0.0)), ("lying", lying), ("sphinx", sphinx),
                        ("kneeling", kneeling)):
            w = Workout(create_analyzer("plank"), WorkoutConfig(target_reps=10, sets=1, **SHORT))
            views = [w.update(pose, t) for t, pose in static(P, 3)]
            self.assertEqual(views[-1].message, "plank_get_in", name)
            self.assertEqual(views[-1].phase, "setup", name)
            self.assertEqual(w.analyzer.counter.state, "idle", name)

    def test_front_view_asks_to_turn(self):
        w = Workout(create_analyzer("plank"), WorkoutConfig(target_reps=10, sets=1, **SHORT))
        views = [w.update(pose, t) for t, pose in static(plank_skeleton(), 2, view="front")]
        self.assertEqual(views[-1].message, "turn_side")

    def test_losing_position_pauses_the_clock(self):
        # 8 с барьж, 4 с бослоо (тоолохгүй), дахин 8 с
        good = static(plank_skeleton(), 8, seed=1)
        stand = static(squat_skeleton(175, [], 0.0), 4, seed=2)
        frames = [(k / 30, pose) for k, (_, pose) in enumerate(good + stand + good)]
        w = Workout(create_analyzer("plank"), WorkoutConfig(target_reps=0, sets=1, **SHORT))
        views = [w.update(pose, t) for t, pose in frames]
        self.assertTrue(10 <= len(w.reps) <= 12, len(w.reps))   # 4 + ~7 секунд (байрлалд дахин орох ~1 с)
        self.assertIn("plank_get_in", [v.message for v in views])

    def test_levels(self):
        self.assertEqual(exercise_config("plank", "easy").min_body_line, 158.0)
        self.assertEqual(exercise_config("plank", "strict").min_knee_angle, 155.0)
        self.assertEqual(exercise_config("plank").top_angle, 165.0)


class PlankAppTest(unittest.TestCase):
    def test_mobile_session_uses_hold_seconds(self):
        s = MobileSession(exercise="plank", demo=True, hold=6, sets=1, rest=5)
        views = [s.demo_frame(i / 30) for i in range(30 * 14)]
        self.assertTrue(views[-1]["hold"])
        self.assertEqual(views[-1]["target"], 6)
        self.assertEqual(views[-1]["phase"], "done")
        json.dumps(views[-1])   # JavaScript-д дамжуулж болно (NaN гэх мэт алга)
        out = s.summary()
        self.assertEqual([(o["exercise"], o["hold"], o["reps"]) for o in out], [("plank", True, 6)])
        # Бусад дасгалын зорилго давталтаар хэвээр
        self.assertEqual(s.workouts["squat"].cfg.target_reps, 10)

    def test_mobile_free_mode_and_no_auto_switch(self):
        s = MobileSession(exercise="plank", free_mode=True, auto_detect=True, demo=True)
        views = [s.demo_frame(i / 30) for i in range(30 * 12)]
        self.assertEqual({v["exercise"] for v in views}, {"plank"})   # суниалт гэж андуурч солихгүй
        self.assertEqual(views[-1]["target"], 0)
        self.assertGreater(views[-1]["total_reps"], 0)

    def test_mobile_api_accepts_plank(self):
        info = json.loads(mobile.info())
        self.assertIn("plank", info["exercises"])
        started = json.loads(mobile.start(json.dumps({"exercise": "plank", "demo": True, "hold": 20})))
        self.assertEqual(started["exercise"], "plank")
        view = json.loads(mobile.demo_frame(0.0))
        self.assertEqual(view["target"], 20)

    def test_desktop_engine_demo_and_csv(self):
        from form_checker.engine import WorkoutEngine
        from form_checker.history import load_history

        with tempfile.TemporaryDirectory() as tmp:
            e = WorkoutEngine(exercise="plank", source="demo", sound=False, log_dir=tmp, auto_detect=True,
                              workout_cfg=WorkoutConfig(target_reps=10, sets=1), hold_seconds=8)
            self.assertIsNone(e.open())
            for _ in range(30 * 16):
                ef = e.step()
                self.assertEqual(ef.exercise, "plank")
                if ef.wv.phase == "done":
                    break
            self.assertEqual(ef.wv.phase, "done")
            self.assertEqual(len(e.workout.reps), 8)
            path = e.close()
            rec = load_history(tmp)[0]
            self.assertEqual((rec.exercise, rec.reps, rec.path), ("plank", 8, path))

    def test_settings_validate_plank(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "settings.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"exercise": "plank", "hold": 45, "design": 3}, f)
            s = load_settings(path)
            self.assertEqual((s["exercise"], s["hold"]), ("plank", 45))
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"exercise": "plank", "hold": 9999, "design": 3}, f)
            self.assertEqual(load_settings(path)["hold"], 30)


if __name__ == "__main__":
    unittest.main()
