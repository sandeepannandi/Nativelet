"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FIELD_LABELS, FIELD_ORDER, type ComponentId, type Field } from "../component-registry";
import styles from "./component-page.module.css";

export function ComponentSidebar({
  current,
  items,
}: {
  current: ComponentId;
  items: { id: ComponentId; title: string; number: string; field: Field }[];
}) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const shown = needle ? items.filter((i) => i.title.toLowerCase().includes(needle)) : items;
    return FIELD_ORDER.map((field) => ({ field, list: shown.filter((i) => i.field === field) })).filter((g) => g.list.length > 0);
  }, [items, q]);
  return (
    <aside className={styles.side}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <Link href="/">Nativelet</Link>
        <span aria-hidden="true">/</span>
        <b>Components</b>
      </nav>
      <input
        className={styles.searchInput}
        placeholder="Search components"
        aria-label="Search components"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <nav aria-label="Components">
        {groups.map((g) => (
          <div className={styles.group} key={g.field}>
            <div className={styles.groupLabel}>{FIELD_LABELS[g.field]}</div>
            {g.list.map((i) => (
              <Link
                key={i.id}
                href={`/components/${i.id}`}
                className={`${styles.item} ${i.id === current ? styles.itemOn : ""}`}
                aria-current={i.id === current ? "page" : undefined}
              >
                <span>{i.title}</span>
                <span className={styles.itemNo}>{i.number}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
