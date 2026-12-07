export class Scope {
    parent;
    vars = new Map();
    constructor(parent = null) {
        this.parent = parent;
    }
    define(b) {
        this.vars.set(b.name, b);
    }
    lookup(name) {
        const local = this.vars.get(name);
        if (local !== undefined)
            return local;
        return this.parent !== null ? this.parent.lookup(name) : null;
    }
    allNames() {
        const out = new Set(this.vars.keys());
        let cur = this.parent;
        while (cur !== null) {
            for (const k of cur.vars.keys())
                out.add(k);
            cur = cur.parent;
        }
        return [...out];
    }
}
//# sourceMappingURL=scope.js.map