from dataclasses import dataclass

PASSWORD = "secret_sauce"


@dataclass(frozen=True)
class User:
    username: str
    password: str


STANDARD_USER = User("standard_user", PASSWORD)
LOCKED_OUT_USER = User("locked_out_user", PASSWORD)
PROBLEM_USER = User("problem_user", PASSWORD)
PERFORMANCE_GLITCH_USER = User("performance_glitch_user", PASSWORD)
ERROR_USER = User("error_user", PASSWORD)
VISUAL_USER = User("visual_user", PASSWORD)
