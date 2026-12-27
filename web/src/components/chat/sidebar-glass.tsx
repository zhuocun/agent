"use client";

import { Sidebar } from "@/components/chat/sidebar";
import type { ChatListSidebarProps } from "@/components/chat/chat-list-area";

export function SidebarGlass(props: ChatListSidebarProps) {
  const {
    listLoading: _listLoading,
    listFailed: _listFailed,
    onRetryList: _onRetryList,
    ...sidebarProps
  } = props;
  void _listLoading;
  void _listFailed;
  void _onRetryList;
  return (
    <>
      <span hidden data-glass-mount="sidebar-glass" />
      <Sidebar {...sidebarProps} />
    </>
  );
}
