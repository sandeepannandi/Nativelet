"use client";
import { useState } from "react";
import styles from "./component-page.module.css";

export function CodePanel({ file, source }: { file: string; source: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className={styles.code} aria-label="Source">
      <div className={styles.codeHead}>
        <span className={styles.codeName}>{file} · {source.split("\n").length} lines</span>
        <button className={styles.chip} type="button" onClick={copy}>{copied ? "Copied" : "Copy code"}</button>
      </div>
      <pre className={styles.codeBody}><code>{source}</code></pre>
    </section>
  );
}
