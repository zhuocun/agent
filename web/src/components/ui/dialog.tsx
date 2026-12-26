"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { useOverlayHistory } from "@/lib/use-overlay-history"
import { useSwipeDismiss } from "@/lib/use-swipe-dismiss"
import { useVisualViewport } from "@/lib/use-visual-viewport"
import { XIcon } from "lucide-react"

function Dialog({
  open,
  onOpenChange,
  ...props
}: DialogPrimitive.Root.Props) {
  const overlayHistoryId = React.useId()
  const onOpenChangeRef = React.useRef(onOpenChange)
  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  })
  useOverlayHistory({
    id: overlayHistoryId,
    open: open === true,
    enabled: typeof open === "boolean",
    setOpen: (next) => {
      // History-driven open/close has no Base UI event details. Callers in
      // this app only read the boolean.
      ;(
        onOpenChangeRef.current as ((nextOpen: boolean) => void) | undefined
      )?.(next)
    },
  })
  return (
    <DialogPrimitive.Root
      data-slot="dialog"
      open={open}
      onOpenChange={onOpenChange}
      {...props}
    />
  )
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogBackdrop({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-backdrop"
      className={cn(
        "fixed inset-0 z-50 bg-scrim/30 backdrop-blur-md transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Tracks whether we're below the `sm` breakpoint (640px), i.e. whether the
 * dialog should present as a bottom sheet. SSR-safe: starts `false` and syncs
 * on mount, so the markup is identical on the server and never mismatches.
 */
function useIsMobileSheet(): boolean {
  const [isMobile, setIsMobile] = React.useState(false)
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mq = window.matchMedia("(max-width: 639.98px)")
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])
  return isMobile
}

function DialogContent({
  className,
  children,
  showGrabber = true,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  /**
   * Render the iOS grabber pill at the top of the mobile bottom sheet. Only
   * ever visible below `sm` (`sm:hidden`); set `false` for sheets that don't
   * want it. Defaults to `true`.
   */
  showGrabber?: boolean
  /**
   * Render the visible top-right ✕ close affordance. Set `false` for compact
   * confirmation sheets that already have explicit actions (e.g. Cancel) — the
   * close button stays in the DOM as `sr-only` so swipe-to-dismiss still routes
   * through it. Defaults to `true`.
   */
  showCloseButton?: boolean
}) {
  const isMobile = useIsMobileSheet()
  const closeRef = React.useRef<HTMLButtonElement>(null)
  // Swipe-to-dismiss drives the dialog closed through the real Close button so
  // it goes through Base UI's own close path (focus return, onOpenChange).
  const { sheetRef, handleProps, contentProps } = useSwipeDismiss({
    enabled: isMobile,
    onDismiss: () => closeRef.current?.click(),
  })

  // The mobile sheet is bottom-pinned, so the iOS software keyboard (which does
  // NOT shrink dvh) slides up *over* focused inputs. Lift the whole sheet by
  // the measured keyboard inset and trim that much off its max-height, so form
  // fields stay visible above the keyboard. Desktop (sm+) is unaffected.
  const { keyboardInset } = useVisualViewport()
  const mobileKeyboardStyle =
    isMobile && keyboardInset > 0
      ? {
          bottom: keyboardInset,
          // Respect each sheet's own cap (`--dialog-max-h`, default 90dvh) so
          // an inline lift does not override Tailwind max-h-[80dvh] ceilings.
          maxHeight: `calc(min(90dvh, var(--dialog-max-h, 90dvh)) - ${keyboardInset}px)`,
        }
      : undefined

  return (
    <DialogPortal>
      <DialogBackdrop />
      <DialogPrimitive.Popup
        ref={sheetRef}
        data-slot="dialog-content"
        // Override glass-strong's blur with the denser dialog blur, and drop
        // the brightness lift (`brightness(1)` is the identity), by retuning
        // the two variables the utility already reads. Setting
        // `backdrop-filter` inline instead would put the property out of reach
        // of the `prefers-reduced-transparency`, `forced-colors` and
        // `@supports` resets in `globals.css`, which all match by class.
        style={
          {
            "--glass-blur": "var(--glass-blur-xl)",
            "--glass-brightness": "1",
            ...mobileKeyboardStyle,
          } as React.CSSProperties
        }
        className={cn(
          // Mobile (default): iOS bottom sheet — full width, pinned to the
          // bottom, rounded top only, capped height, home-indicator-safe bottom
          // padding. Slides up/down with iOS sheet easing.
          "glass-strong fixed inset-x-0 bottom-0 z-50 grid w-full gap-4 rounded-t-3xl rounded-b-none p-6 pb-[max(env(safe-area-inset-bottom),1rem)] pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] text-foreground",
          "[--dialog-max-h:90dvh] max-h-[90dvh] transition-[transform,opacity] duration-[400ms] ease-[var(--ease-ios-sheet)] max-sm:data-[ending-style]:translate-y-full max-sm:data-[starting-style]:translate-y-full",
          // Desktop (sm+): restore the centered modal — reset the sheet anchor,
          // radius and slide, and swap back to the scale+fade transition. The
          // centering -translate keeps composing with scale during the anim.
          "sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:rounded-b-3xl sm:p-6 sm:pb-6 sm:transition-[transform,opacity] sm:duration-300 sm:ease-[var(--ease-ios-smooth)] sm:data-[ending-style]:scale-95 sm:data-[ending-style]:opacity-0 sm:data-[starting-style]:scale-95 sm:data-[starting-style]:opacity-0",
          className
        )}
        {...contentProps}
        {...props}
      >
        {showGrabber ? (
          <div
            aria-hidden
            {...handleProps}
            className="-mt-2.5 mx-auto h-1.5 w-9 shrink-0 cursor-grab touch-none rounded-full bg-foreground/25 sm:hidden"
          />
        ) : null}
        {children}
        <DialogPrimitive.Close
          ref={closeRef}
          data-slot="dialog-close"
          aria-hidden={!showCloseButton ? true : undefined}
          tabIndex={!showCloseButton ? -1 : undefined}
          // Kept mounted even when hidden: swipe-to-dismiss clicks this ref.
          className={cn(
            showCloseButton
              ? "absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-sm opacity-70 transition-[opacity,transform] ease-ios-spring hover:opacity-100 active:scale-[0.96] active:duration-[70ms] motion-reduce:active:scale-100 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
              : "sr-only"
          )}
        >
          <XIcon />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "flex flex-col gap-1.5 text-center sm:text-left",
        className
      )}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("ui-body text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  useIsMobileSheet,
}
