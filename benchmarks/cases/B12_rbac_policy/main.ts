type Role = "Admin" | "Editor" | "Viewer";
type Action = "Read" | "Write" | "Delete";

interface Ctx {
  readonly userId: number;
  readonly ownerId: number;
  readonly role: Role;
  readonly locked: boolean;
}

function canDo(c: Ctx, act: Action): boolean {
  switch (c.role) {
    case "Admin": return true;
    case "Editor":
      switch (act) {
        case "Read": return true;
        case "Write": return !c.locked && c.userId === c.ownerId;
        case "Delete": return false;
      }
    case "Viewer":
      return act === "Read";
  }
}

function main(): void {
  const c1: Ctx = { userId: 7, ownerId: 7, role: "Editor", locked: false };
  const c2: Ctx = { ...c1, locked: true };
  console.log(`${canDo(c1, "Write")}|${canDo(c2, "Write")}|${canDo(c1, "Delete")}`);
}

main();
