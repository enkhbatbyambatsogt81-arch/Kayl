"""Цонхтой интерфейсийн тохиргоог (сүүлд сонгосон дасгал, давталт, сет ...) хадгалах."""

from __future__ import annotations

import json
import os

from .paths import DATA_DIR

SETTINGS_PATH = os.path.join(DATA_DIR, "settings.json")

DEFAULTS = {
    "exercise": "squat",
    "reps": 10,
    "hold": 30,              # 3.5: планк, нэг сетэд барих секунд
    "sets": 3,
    "rest": 60,
    "free_mode": False,
    "sound": True,
    "model": "lite",
    "source": "camera",      # camera / video / demo
    "camera_index": 0,
    "video_path": "",
    "mirror": True,
    "appearance": "light",   # light / dark / system (2.2-оос цагаан анхдагч)
    "onboarded": False,      # анх нээхэд гарах танилцуулгыг үзсэн эсэх
    "level": "normal",       # шалгуурын түвшин: easy / normal / strict (2.0)
    "auto_detect": False,    # дасгалыг биеийн байрлалаар автоматаар таних (2.0; 2.3-аас унтраалттай)
    "ui_scale": 1.0,         # цонхны элементүүдийн хэмжээ (2.1): 1.0 = 100%
    "design": 3,             # интерфейсийн загварын хувилбар (2.2: цагаан, минимал; 2.3: эхлэх урсгал)
}


# Сонголттой утгууд ба тоон хязгаар (гараар засварласан эсвэл гэмтсэн файлаас хамгаална)
CHOICES = {
    "exercise": ("squat", "pushup", "plank"),
    "model": ("lite", "full"),          # GUI-д эдгээр хоёр л байна
    "source": ("camera", "video", "demo"),
    "appearance": ("light", "dark", "system"),
    "level": ("easy", "normal", "strict"),
}
RANGES = {"reps": (1, 50), "hold": (5, 600), "sets": (1, 10), "rest": (0, 600), "camera_index": (0, 9),
          "ui_scale": (0.7, 2.5), "design": (1, 99)}


def _valid(key, value):
    default = DEFAULTS[key]
    if isinstance(default, bool) or isinstance(value, bool):
        return isinstance(value, bool) and isinstance(default, bool)
    if isinstance(default, float) and isinstance(value, int):
        value = float(value)  # JSON-д 1.0-ийг 1 гэж бичсэн байж болно
    if not isinstance(value, type(default)):
        return False
    if key in CHOICES:
        return value in CHOICES[key]
    if key in RANGES:
        lo, hi = RANGES[key]
        return lo <= value <= hi
    return True


def load_settings(path=SETTINGS_PATH):
    data = dict(DEFAULTS)
    try:
        with open(path, encoding="utf-8") as f:
            saved = json.load(f)
        if isinstance(saved, dict):
            # Мэдэгдэх түлхүүр, зөв төрөл, зөвшөөрөгдсөн утгыг л авна
            for k, v in saved.items():
                if k in DEFAULTS and _valid(k, v):
                    data[k] = float(v) if isinstance(DEFAULTS[k], float) else v
            # 2.2-оос өмнөх файлд «харанхуй» нь анхдагч утгаараа хадгалагдсан байдаг. Шинэ цагаан загварыг
            # нэг удаа асаана; түүнээс хойш хэрэглэгчийн сонгосон горим хадгалагдана.
            old = data["design"] if "design" in saved else 1
            if old < 2:
                data["appearance"] = DEFAULTS["appearance"]
            # 2.3: дасгалыг хэрэглэгч эхлэх урсгалд өөрөө сонгодог тул автомат танилтыг нэг удаа унтраана
            if old < 3:
                data["auto_detect"] = False
            data["design"] = DEFAULTS["design"]
    except (OSError, ValueError):
        pass
    return data


def save_settings(data, path=SETTINGS_PATH):
    try:
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump({k: data[k] for k in DEFAULTS if k in data}, f, ensure_ascii=False, indent=2)
        return True
    except OSError:
        return False
