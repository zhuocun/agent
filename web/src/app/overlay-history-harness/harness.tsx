"use client";

import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

// Overlay B is declared before A so B's close runs first while B is the top
// history entry. That queues close A and open C behind B's history.back().
export function OverlayHistoryHarness() {
  const [aOpen, setAOpen] = useState(false);
  const [bOpen, setBOpen] = useState(false);
  const [cOpen, setCOpen] = useState(false);

  return (
    <main>
      <button type="button" onClick={() => setAOpen(true)}>
        Open A
      </button>
      <Dialog open={bOpen} onOpenChange={setBOpen}>
        <DialogContent>
          <DialogTitle>Overlay B</DialogTitle>
          <button
            type="button"
            onClick={() => {
              setBOpen(false);
              setAOpen(false);
              setCOpen(true);
            }}
          >
            Close B and A, open C
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={aOpen} onOpenChange={setAOpen}>
        <DialogContent>
          <DialogTitle>Overlay A</DialogTitle>
          <button type="button" onClick={() => setBOpen(true)}>
            Open B
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={cOpen} onOpenChange={setCOpen}>
        <DialogContent>
          <DialogTitle>Overlay C</DialogTitle>
        </DialogContent>
      </Dialog>
    </main>
  );
}
