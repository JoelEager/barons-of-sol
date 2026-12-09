import { GAME_TITLE } from "../config";

export const BASE_TITLE = GAME_TITLE;
const HIDDEN_TURN_ALERT = "▶ Your turn";
const HIDDEN_TRADE_ALERT = "▶ Trade offer";
const TITLE_BLINK_MS = 1000;

export interface TabAttentionInput {
  inGame: boolean;
  spectating: boolean;
  myTurn: boolean;
  hasToken: boolean;
  gameOver: boolean;
  currentPlayerName: string;
  /** Viewer must answer a trade, so the title says so. */
  tradeOffer?: boolean;
}

function activeTitle(input: TabAttentionInput): string {
  if (!input.inGame) return BASE_TITLE;
  if (input.gameOver) return `${BASE_TITLE} · Game over`;
  if (input.spectating || !input.hasToken) return `${BASE_TITLE} · Spectating`;
  if (input.myTurn && input.tradeOffer) return `Trade offer · ${BASE_TITLE}`;
  if (input.myTurn) return `Your turn · ${BASE_TITLE}`;
  const who = input.currentPlayerName || "another player";
  return `${BASE_TITLE} · ${who}'s turn`;
}

function canNudgeForTurn(input: TabAttentionInput): boolean {
  return input.inGame && !input.gameOver && !input.spectating && input.hasToken && input.myTurn;
}

export function maybeRequestNotificationPermission(): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "default") {
    void Notification.requestPermission();
  }
}

function hiddenAlert(input: TabAttentionInput): string {
  return input.tradeOffer ? HIDDEN_TRADE_ALERT : HIDDEN_TURN_ALERT;
}

function sendTurnNotification(tradeOffer: boolean): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(tradeOffer ? "Trade offer in Barons of Sol" : "Your turn in Barons of Sol", {
      body: tradeOffer ? "Return to the tab to respond to the trade." : "Return to the tab to roll and move.",
      tag: tradeOffer ? "barons-trade-offer" : "barons-your-turn",
    });
  } catch {
    // Some embedded browsers disable notifications.
  }
}

export interface TabAttentionController {
  update(input: TabAttentionInput): void;
  destroy(): void;
}

export function createTabAttentionController(
  doc: Pick<Document, "hidden" | "title"> & {
    addEventListener(type: "visibilitychange", listener: () => void): void;
    removeEventListener(type: "visibilitychange", listener: () => void): void;
  },
): TabAttentionController {
  let blinkTimer: ReturnType<typeof setInterval> | undefined;
  let blinkOnAlert = true;
  let lastInput: TabAttentionInput | null = null;
  let wasMyTurn = false;

  function stopBlink() {
    if (blinkTimer) clearInterval(blinkTimer);
    blinkTimer = undefined;
  }

  function applyVisibleTitle() {
    if (!lastInput) {
      doc.title = BASE_TITLE;
      return;
    }
    doc.title = activeTitle(lastInput);
  }

  function startBlink() {
    stopBlink();
    blinkOnAlert = true;
    const alertTitle = lastInput ? hiddenAlert(lastInput) : HIDDEN_TURN_ALERT;
    doc.title = alertTitle;
    blinkTimer = setInterval(() => {
      blinkOnAlert = !blinkOnAlert;
      doc.title = blinkOnAlert ? (lastInput ? hiddenAlert(lastInput) : HIDDEN_TURN_ALERT) : BASE_TITLE;
    }, TITLE_BLINK_MS);
  }

  function syncTitle() {
    if (!lastInput) return;
    if (canNudgeForTurn(lastInput) && doc.hidden) {
      startBlink();
      return;
    }
    stopBlink();
    applyVisibleTitle();
  }

  const onVisibility = () => {
    syncTitle();
  };

  doc.addEventListener("visibilitychange", onVisibility);

  return {
    update(input: TabAttentionInput) {
      const turnEdge = input.myTurn && !wasMyTurn;
      wasMyTurn = input.myTurn;
      lastInput = input;

      if (turnEdge && canNudgeForTurn(input) && doc.hidden) {
        sendTurnNotification(Boolean(input.tradeOffer));
      }
      syncTitle();
    },
    destroy() {
      stopBlink();
      doc.removeEventListener("visibilitychange", onVisibility);
      doc.title = BASE_TITLE;
      lastInput = null;
      wasMyTurn = false;
    },
  };
}