"use client";

import { useTransition } from "react";
import { moveSiblingAction } from "@/app/admin/actions";

export function SiblingButtons({ id, first, last }: { id: string; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  const move = (delta: -1 | 1) => start(() => moveSiblingAction(id, delta));
  return (
    <span className="sibling-buttons">
      <button type="button" disabled={first || pending} onClick={() => move(-1)} aria-label="Nach oben">
        ↑
      </button>
      <button type="button" disabled={last || pending} onClick={() => move(1)} aria-label="Nach unten">
        ↓
      </button>
    </span>
  );
}
