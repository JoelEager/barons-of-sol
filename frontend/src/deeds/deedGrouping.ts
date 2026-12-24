import { nodeLabel } from "../board/nodeNames";
import { board, nodesById, type GroupId } from "../board/board";
import { groupColor } from "../board/boardLayout";
import { GROUP_NAMES } from "../config";

export interface DeedGroupPresentation {
  id: string;
  name: string;
  color: string;
}

export interface DeedGroupedItems<T> extends DeedGroupPresentation {
  items: T[];
}

export interface DeedGroup extends DeedGroupPresentation {
  nodeIds: string[];
}

const groupOrder = new Map<string, number>(
  board.groups.map((groupId, index) => [groupId, index]),
);

function compareGroupIds(a: string, b: string): number {
  return (
    (groupOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
    (groupOrder.get(b) ?? Number.MAX_SAFE_INTEGER)
  );
}

function presentation(groupId: string): DeedGroupPresentation {
  return {
    id: groupId,
    name: GROUP_NAMES[groupId as GroupId] ?? groupId,
    color: groupColor(groupId),
  };
}

export function groupItemsByDeedGroup<T>(
  items: readonly T[],
  nodeIdOf: (item: T) => string,
): DeedGroupedItems<T>[] {
  const byGroup = new Map<string, T[]>();
  for (const item of items) {
    const groupId = nodesById().get(nodeIdOf(item))?.deed?.group ?? "Unknown";
    byGroup.set(groupId, [...(byGroup.get(groupId) ?? []), item]);
  }
  return [...byGroup.entries()]
    .sort(([a], [b]) => compareGroupIds(a, b))
    .map(([groupId, groupItems]) => ({
      ...presentation(groupId),
      items: groupItems,
    }));
}

export function deedGroups(nodeIds: readonly string[]): DeedGroup[] {
  return groupItemsByDeedGroup(nodeIds, (nodeId) => nodeId).map(({ items, ...group }) => ({
    ...group,
    nodeIds: [...items].sort((a, b) => nodeLabel(a).localeCompare(nodeLabel(b))),
  }));
}
