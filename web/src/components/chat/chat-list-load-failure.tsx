"use client";

export function ChatListLoadFailure({
  onRetryList,
}: {
  onRetryList?: () => void;
}) {
  return (
    <div role="alert">
      <p>Couldn&apos;t Load Your Chats</p>
      <button type="button" onClick={() => onRetryList?.()}>
        Try Again
      </button>
    </div>
  );
}
