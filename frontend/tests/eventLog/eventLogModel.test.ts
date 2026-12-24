import { describe, expect, it } from "vitest";
import {
  describeEvent,
  groupEventsIntoTurns,
  summarizeTurn,
  type GameEvent,
} from "../../src/eventLog/eventLogModel";

describe("buy_offer visibility", () => {
  it("hides offer line when followed by bought on same node", () => {
    const raw: GameEvent[] = [
      ev({ kind: "buy_offer", node_id: "Jupiter", amount: 250 }),
      ev({ kind: "bought", node_id: "Jupiter", amount: 250 }),
      ev({ kind: "buy_offer", node_id: "Mars", amount: 100 }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
    ];
    const { turns } = groupEventsIntoTurns(raw, labels.playerName);
    expect(turns[0].events.map((row) => row.event.kind)).toEqual(["bought", "buy_offer"]);
  });
});

const labels = {
  playerName: (id: string) => ({ ada: "Ada", bea: "Bea", cy: "Cy" })[id] ?? id,
};

function ev(partial: GameEvent): GameEvent {
  return { player_id: "ada", ...partial };
}

describe("groupEventsIntoTurns", () => {
  it("splits on turn_ended and ignores ai_action for grouping", () => {
    const raw: GameEvent[] = [
      ev({ kind: "game_started" }),
      ev({ kind: "moved", node_id: "Mars", dice: [2, 3] }),
      ev({ kind: "ai_action", detail: "roll", player_id: "bea" }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      ev({ kind: "moved", player_id: "bea", node_id: "Venus", dice: [4, 4] }),
    ];
    const { preamble, turns } = groupEventsIntoTurns(raw, labels.playerName);
    expect(preamble).toHaveLength(1);
    expect(turns).toHaveLength(2);
    expect(turns[0].playerId).toBe("ada");
    expect(turns[0].complete).toBe(true);
    expect(turns[0].events.map((r) => r.event.kind)).toEqual(["moved"]);
    expect(turns[1].playerId).toBe("bea");
    expect(turns[1].complete).toBe(false);
    expect(turns[1].dice).toEqual([4, 4]);
  });

  it("keeps an empty in-progress turn after turn_ended", () => {
    const raw: GameEvent[] = [
      ev({ kind: "moved", dice: [1, 1] }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
    ];
    const { turns } = groupEventsIntoTurns(raw, labels.playerName);
    expect(turns.at(-1)).toMatchObject({
      playerId: "bea",
      events: [],
      complete: false,
      summary: "—",
    });
  });

  it("places the winner outside the final turn as a postscript", () => {
    const raw: GameEvent[] = [
      ev({ kind: "game_started" }),
      ev({ kind: "moved", node_id: "Mars", dice: [2, 3] }),
      ev({ kind: "game_over", player_id: "bea" }),
    ];
    const { preamble, turns, postscript } = groupEventsIntoTurns(raw, labels.playerName);
    expect(preamble).toHaveLength(1);
    expect(turns).toHaveLength(1);
    expect(turns[0].events.map((row) => row.event.kind)).toEqual(["moved"]);
    expect(turns[0].complete).toBe(true);
    expect(postscript.map((row) => row.event.kind)).toEqual(["game_over"]);
  });
});

describe("describeEvent", () => {
  it("covers event kinds that previously rendered raw", () => {
    const log: GameEvent[] = [
      ev({ kind: "placed_station", node_id: "Mars" }),
      ev({ kind: "sold_deed", node_id: "Mercury", amount: 120 }),
      ev({ kind: "sold_tokens", amount: 2, detail: "200" }),
      ev({ kind: "takeover", node_id: "Venus", other_id: "bea", amount: 180 }),
      ev({ kind: "buy_offer", node_id: "Jupiter", amount: 250 }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toContain("placed a Fuel Depot on Mars");
    expect(describeEvent(log[1], labels, log, 1)).toContain("sold Mercury to The Syndicate");
    expect(describeEvent(log[2], labels, log, 2)).toContain("2 Fuel Depots");
    expect(describeEvent(log[3], labels, log, 3)).toContain("took Venus from Bea");
    expect(describeEvent(log[4], labels, log, 4)).toContain("may buy Jupiter");
  });

  it("suffixes the group for deeds in the gas-giant systems", () => {
    const log: GameEvent[] = [
      ev({ kind: "bought", node_id: "Jupiter_Io", amount: 140 }),
      ev({ kind: "moved", node_id: "Saturn_Titan", dice: [1, 2] }),
      ev({ kind: "sold_deed", node_id: "Neptune_Triton", amount: 220 }),
      ev({ kind: "bought", node_id: "Uranus_Miranda", amount: 100 }),
      ev({ kind: "bought", node_id: "Mars_Phobos", amount: 60 }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toContain("bought Io (Jupiter)");
    expect(describeEvent(log[1], labels, log, 1)).toContain("moved to Titan (Saturn)");
    expect(describeEvent(log[2], labels, log, 2)).toContain("sold Triton (Neptune)");
    expect(describeEvent(log[3], labels, log, 3)).toContain("bought Miranda (Uranus)");
    expect(describeEvent(log[4], labels, log, 4)).toContain("bought Phobos");
    expect(describeEvent(log[4], labels, log, 4)).not.toContain("(Mars)");
  });

  it("describes a trade with deed names and credits", () => {
    const event = ev({
      kind: "trade_offered",
      other_id: "bea",
      terms: {
        opener_id: "ada",
        partner_id: "bea",
        give_deeds: ["Mercury"],
        give_credits: 0,
        get_deeds: [],
        get_credits: 100,
      },
    });
    const line = describeEvent(event, labels, [event], 0);
    expect(line).toContain("offered Bea a trade");
    expect(line).toContain("Mercury");
    expect(line).toContain("100 Credits");
  });

  it("suffixes gas-giant groups on deeds inside trade terms", () => {
    const event = ev({
      kind: "trade_offered",
      other_id: "bea",
      terms: {
        opener_id: "ada",
        partner_id: "bea",
        give_deeds: ["Jupiter_Europa"],
        give_credits: 0,
        get_deeds: ["Mars"],
        get_credits: 50,
      },
    });
    const line = describeEvent(event, labels, [event], 0);
    expect(line).toContain("Europa (Jupiter)");
    expect(line).toContain("Mars, 50 Credits");
    expect(line).not.toContain("(Mars)");
  });

  it("names what the creditor received on bankruptcy", () => {
    const log: GameEvent[] = [
      ev({
        kind: "bankrupt",
        player_id: "bea",
        other_id: "ada",
        node_id: "Mercury",
        amount: 1035,
        holdings: { credits: 50, deeds: ["Venus"], stations: 0 },
      }),
      ev({
        kind: "bankrupt",
        player_id: "cy",
        other_id: "ada",
        node_id: "Mars",
        amount: 200,
      }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Bea declared bankruptcy; Ada received 50 Credits, 1 deed (debt 1,035 Credits at Mercury)",
    );
    expect(describeEvent(log[1], labels, log, 1)).toBe(
      "Cy declared bankruptcy; holdings went to Ada (debt 200 Credits at Mars)",
    );
  });

  it("does not duplicate Trader Station in station bonus copy", () => {
    const log: GameEvent[] = [
      ev({
        kind: "station_bonus",
        node_id: "Station_1",
        amount: 450,
        detail: "credits",
      }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Ada collected 450 Credits at Trader Station I",
    );
  });

  it("omits fuel clause when zero pellets spent", () => {
    const log: GameEvent[] = [ev({ kind: "moved", node_id: "Europa", dice: [2, 3], amount: 0 })];
    expect(describeEvent(log[0], labels, log, 0)).toBe("Ada rolled 2 + 3; moved to Europa");
  });

  it("describes seat claims", () => {
    const log: GameEvent[] = [
      ev({ kind: "joined", player_id: "bea" }),
      ev({ kind: "seat_reclaimed", player_id: "bea" }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe("Bea joined");
    expect(describeEvent(log[1], labels, log, 1)).toBe(
      "Bea's seat was claimed again from another device",
    );
  });

  it("shows fuel on moved and card title on flare_drawn", () => {
    const log: GameEvent[] = [
      ev({ kind: "moved", node_id: "Mars", dice: [3, 4], amount: 2 }),
      ev({
        kind: "flare_drawn",
        player_id: "bea",
        detail: "SF_ADV_VENUS",
      }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Ada rolled 3 + 4; moved to Mars; spent 2 Fusion Pellets",
    );
    expect(describeEvent(log[1], labels, log, 1)).toBe(
      "Bea drew Solar Flare: Morning star",
    );
  });

  it("notes flare advance when already on the destination", () => {
    const log: GameEvent[] = [
      ev({ kind: "moved", node_id: "Venus", dice: [1, 2] }),
      ev({
        kind: "flare_advance",
        node_id: "Venus",
        amount: 2,
        detail: "SF_ADV_VENUS",
      }),
    ];
    expect(describeEvent(log[1], labels, log, 1)).toContain("already there");
  });

  it("warns how many turns remain before camping elimination", () => {
    const log: GameEvent[] = [
      ev({ kind: "camp_warning", node_id: "Mars", amount: 3 }),
      ev({ kind: "camp_warning", node_id: "Mars", amount: 1 }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Ada is camping at Mars; 3 turns left to move",
    );
    expect(describeEvent(log[1], labels, log, 1)).toBe(
      "Ada is camping at Mars; 1 turn left to move",
    );
  });

  it("names old and new seats on renamed", () => {
    const log: GameEvent[] = [
      ev({ kind: "renamed", player_id: "ada", detail: "Captain Ada" }),
      ev({ kind: "renamed", player_id: "bea" }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Captain Ada is now known as Ada",
    );
    expect(describeEvent(log[1], labels, log, 1)).toBe("Bea changed their name");
  });

  it("tightens refuel copy for free and player-paid fuel", () => {
    const log: GameEvent[] = [
      ev({ kind: "refueled", node_id: "Venus", amount: 2, other_id: "ada", detail: "0" }),
      ev({ kind: "refueled", node_id: "Venus", amount: 1, other_id: "bea", detail: "25" }),
      ev({ kind: "refueled", node_id: "Earth", amount: 3, detail: "75" }),
    ];
    expect(describeEvent(log[0], labels, log, 0)).toBe(
      "Ada refueled 2 Fusion Pellets at Venus",
    );
    expect(describeEvent(log[1], labels, log, 1)).toBe(
      "Ada bought 1 Fusion Pellet from Bea at Venus for 25 Credits",
    );
    expect(describeEvent(log[2], labels, log, 2)).toBe(
      "Ada bought 3 Fusion Pellets at Earth for 75 Credits",
    );
  });
});

describe("summarizeTurn", () => {
  it("counts the turns left on a camp warning", () => {
    const events = [
      { event: ev({ kind: "camp_warning", node_id: "Mars", amount: 3 }), logIndex: 0 },
      { event: ev({ kind: "camp_warning", node_id: "Mars", amount: 1 }), logIndex: 1 },
    ];
    expect(summarizeTurn(events, "ada", labels.playerName)).toBe(
      "Camping at Mars; 3 turns left to move; Camping at Mars; 1 turn left to move",
    );
  });

  it("builds a short line from key outcomes", () => {
    const events = [
      { event: ev({ kind: "moved", node_id: "Mars" }), logIndex: 0 },
      {
        event: ev({
          kind: "rent_paid",
          amount: 50,
          other_id: "bea",
          node_id: "Mars",
        }),
        logIndex: 1,
      },
    ];
    expect(summarizeTurn(events, "ada", labels.playerName)).toBe(
      "Landed on Mars; Paid 50 Credits rent",
    );
  });

  it("names the previous owner in a takeover", () => {
    const events = [
      {
        event: ev({ kind: "takeover", node_id: "Venus", other_id: "bea", amount: 180 }),
        logIndex: 0,
      },
    ];
    expect(summarizeTurn(events, "ada", labels.playerName)).toBe(
      "Took Venus from Bea",
    );
  });
});