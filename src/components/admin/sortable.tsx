"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useId, type HTMLAttributes, type ReactNode } from "react";

/**
 * A vertical list whose items can be reordered by dragging their handle, or
 * with the keyboard (focus the handle, space, arrow keys, space).
 * `onMove` gets the old and the new index.
 */
export function SortableList(props: {
  ids: string[];
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const id = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = props.ids.indexOf(String(active.id));
    const to = props.ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) props.onMove(from, to);
  };
  return (
    <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={props.ids} strategy={verticalListSortingStrategy}>
        {props.children}
      </SortableContext>
    </DndContext>
  );
}

export type DragHandleProps = HTMLAttributes<HTMLElement> & { ref: (element: HTMLElement | null) => void };

/** Wires up one item of a `SortableList`; spread `handle` onto the drag handle. */
export function useSortableItem(id: string) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return {
    ref: setNodeRef,
    style: {
      // Translate only: scaling would distort items of different heights.
      transform: CSS.Translate.toString(transform),
      transition,
      ...(isDragging ? { position: "relative" as const, zIndex: 1, opacity: 0.85 } : {}),
    },
    handle: { ...attributes, ...listeners, ref: setActivatorNodeRef } as DragHandleProps,
  };
}

export function DragHandle({ label, ...handle }: DragHandleProps & { label: string }) {
  return (
    <button type="button" className="drag-handle" aria-label={label} title="Ziehen zum Sortieren" {...handle}>
      ⠿
    </button>
  );
}

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list];
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}
