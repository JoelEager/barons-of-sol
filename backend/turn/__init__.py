"""One turn, as plain data.

Callers pass the dice. Nothing here reads a clock or a random source, and
nothing here writes DynamoDB. `new_game` deals the starting Credits,
Fusion Pellets, and Fuel Depots. `roll` then either moves, asks
for a destination, or stops on a hook this slice does not resolve:

- `solar_flare` — doubles. The roll draws the card, and the player
  confirms before its effect lands. A turn that starts on a space bar
  draws the same way instead of rolling. Cards that need input
  (multiplier rolls, destination picks, and deed picks) skip the confirm
  and open their own phase.
- `debt` — rent the Credits in hand cannot cover. Sell unplaced Fuel Depots
  and deeds back to The Syndicate in any order. Whatever is still owed
  after that is bankruptcy: the creditor takes what remains. The debtor
  may also trade with another player; settling the debt is the same either way.
- `trade_offer` — a negotiation opened by the turn owner. The turn stays
  put until the acting seat accepts or declines.
- `stranded` — on a body, under `min_fuel_to_depart`, and this space cannot
  sell enough pellets to close the gap. Resolving it removes the ship.
  If the space can sell them, `roll` refuses and stays in `pre_roll`.
- `takeover` — landed on another player's planet or moon with no fuel
  station and a tank in the gray band. The visitor may buy that deed from
  the owner instead of paying rent.

`pre_roll` and `post_roll` are the free-action windows: refuel where pellets
are sold, buy Fuel Depots on a Trader Station, place a Fuel Depot on a
planet or moon you own, and sell a deed back to The Syndicate from any
space. Unplaced Fuel Depots are sold at a Trader Station, or from anywhere
while a debt is being settled.

Landing order, which matters when a bonus has to fund the rent or a takeover:

1. Spend pellets and move, when the move actually leaves.
2. Earth pass or Earth land (the land bonus replaces the pass).
3. Trader Station bonus, only on the space where the ship stops.
4. Low-tank takeover, when it applies; otherwise rent, or an offer to buy
   an unowned deed.

A stay (unpaid fuel, or wells) skips the bonuses and charges rent again
when another player owns the space. It does not offer the deed for sale a
second time. A pull-well that leaves the ship on the node it already
occupied spends the pellets and is not a new landing.
"""

from .core import (
    acting_player,
    current_player,
    find_player,
    new_game,
    owned_deeds,
    rename_player,
)
from .economy import (
    buy_stations,
    buyback_price,
    declare_bankruptcy,
    group_count,
    group_income,
    owns_body,
    place_station,
    purchase_price,
    refuel,
    rent_due,
    resolve_stranded,
    sell_deed,
    sell_tokens,
)
from .flares import (
    choose_flare_deed,
    choose_flare_destination,
    complete_flare_multiplier,
    flare_deed_targets,
    play_solar_flare,
)
from .landing import accept_takeover, buy_deed, decline_buy, decline_takeover
from .model import (
    BUY,
    CHOOSE_FLARE_DEED,
    CHOOSE_MOVE,
    DEBT,
    FLARE_MULTIPLIER,
    GAME_OVER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    TAKEOVER,
    TRADE_OFFER,
    BuyOffer,
    ChooseMove,
    DebtDue,
    DeedState,
    Event,
    FlareChooseDeed,
    FlareMultiplierPending,
    FlareReveal,
    GameState,
    Player,
    StrandedPending,
    TakeoverOffer,
    TradeOffer,
    TurnError,
)
from .trade import (
    MAX_DECLINED_TRADE_NEGOTIATIONS_PER_RECIPIENT_PER_TURN,
    MAX_TRADE_COUNTERS,
    accept_trade,
    counter_trade,
    decline_trade,
    propose_trade,
)
from .movement import choose_destination, end_turn, roll
