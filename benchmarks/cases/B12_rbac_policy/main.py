from dataclasses import dataclass, replace
from typing import Literal

Role = Literal["Admin", "Editor", "Viewer"]
Action = Literal["Read", "Write", "Delete"]


@dataclass(frozen=True)
class Ctx:
    user_id: int
    owner_id: int
    role: Role
    locked: bool


def can_do(c: Ctx, act: Action) -> bool:
    if c.role == "Admin":
        return True
    if c.role == "Editor":
        if act == "Read":
            return True
        if act == "Write":
            return (not c.locked) and (c.user_id == c.owner_id)
        return False
    return act == "Read"


def main() -> None:
    c1 = Ctx(user_id=7, owner_id=7, role="Editor", locked=False)
    c2 = replace(c1, locked=True)
    print(f"{str(can_do(c1, 'Write')).lower()}|{str(can_do(c2, 'Write')).lower()}|{str(can_do(c1, 'Delete')).lower()}")


if __name__ == "__main__":
    main()
