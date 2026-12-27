"use client";

import type { Sidebar } from "@/components/chat/sidebar";
import type { ChatListSidebarProps } from "@/components/chat/chat-list-area";

export function SidebarGlass({
  current: Current,
  listLoading: _listLoading,
  ...sidebarProps
}: ChatListSidebarProps & {
  current: typeof Sidebar;
}) {
  void _listLoading;
  return (
    <>
      <span hidden data-glass-mount="sidebar-glass" />
      <Current {...sidebarProps} />
    </>
  );
}
