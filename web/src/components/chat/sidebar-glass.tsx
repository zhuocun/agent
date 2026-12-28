"use client";

import type { Sidebar } from "@/components/chat/sidebar";
import type { ChatListSidebarProps } from "@/components/chat/chat-list-area";
import { ChatListLoadFailure } from "@/components/chat/chat-list-load-failure";

export function SidebarGlass({
  current: Current,
  listLoading: _listLoading,
  listFailed,
  onRetryList,
  ...sidebarProps
}: ChatListSidebarProps & {
  current: typeof Sidebar;
}) {
  void _listLoading;
  const current = (
    <Current {...sidebarProps} hideEmptyChats={!!listFailed} />
  );
  return (
    <>
      <span hidden data-glass-mount="sidebar-glass" />
      {listFailed ? (
        <div data-chat-list-failed="">
          <ChatListLoadFailure onRetryList={onRetryList} />
          {current}
        </div>
      ) : (
        current
      )}
    </>
  );
}
