import type { BotSettings } from '../types/trading';
import { DEFAULT_BOT_SETTINGS } from '../types/trading';

export function buildMt5EaTemplate(
  webhookUrl: string,
  settings: BotSettings = DEFAULT_BOT_SETTINGS
): string {
  const safeUrl = (webhookUrl || 'https://your-em-bot-server/api/mt5/ea/sync').replace(/"/g, '');
  const pairsCsv = (settings.selectedPairs?.length ? settings.selectedPairs : DEFAULT_BOT_SETTINGS.selectedPairs).join(',');
  const b = (v: boolean) => (v ? 'true' : 'false');

  return `//+------------------------------------------------------------------+
//|                                                EM_BOT_Bridge.mq5 |
//|                     EM BOT v7.0 - Trade Smart, Trade Disciplined |
//|   Full M1 Scanner (EMA 5/9/21 + EMA 50 + RSI 14 + ATR 14) +      |
//|   Spread Rating Filter + 1-3 Positions/Pair + Remote Bridge      |
//|                                                                  |
//|   INSTALL (MT5 Desktop / VPS only - not MT5 Android app):        |
//|   1) Open MetaEditor (F4), paste into Experts/EM_BOT_Bridge.mq5  |
//|   2) Compile (F7) and verify 0 errors.                           |
//|   3) MT5 > Tools > Options > Expert Advisors:                    |
//|      - Check "Allow Algorithmic Trading"                         |
//|      - Check "Allow WebRequest for listed URL" and add your URL  |
//|   4) Attach to any M1 chart on a DEMO account first.             |
//+------------------------------------------------------------------+
#property copyright "EM BOT Trading"
#property version   "7.00"

// Standalone MQL5 EA (zero external #include dependencies)

//--- Bridge & Sync Settings
input string InpBridgeUrl            = "${safeUrl}";
input string InpBridgeSecret         = "";         // Paste MT5_BRIDGE_SECRET from your server env
input int    InpSyncSeconds          = 10;         // Server heartbeat / remote command poll interval
input ulong  InpMagicNumber          = 700700;     // Unique EA magic number
input bool   InpEnableBridgeSync     = true;       // Enable remote sync to EM BOT mobile app

//--- Multi-Pair M1 Scanner Settings
input string InpPairs                = "${pairsCsv}";
input int    InpScanIntervalSec      = ${Math.max(10, Math.min(300, Math.round(settings.scanIntervalSeconds)))};
input bool   InpAutoStartTrading     = true;       // Start autonomous scanning immediately on attach
input bool   InpShowHudPanel         = true;       // Render Black & Gold scanner HUD on chart

//--- Lot Sizing & Risk Limits
input bool   InpAutoLotSizing        = ${b(settings.autoLotSizing)};
input double InpRiskPercent          = ${settings.riskPercent.toFixed(2)};
input double InpFixedLotSize         = ${settings.fixedLotSize.toFixed(2)};
input int    InpMaxOpenTrades        = ${Math.max(1, Math.min(10, Math.round(settings.maxOpenTrades)))};        // Global cap (1..10)
input int    InpMaxPositionsPerPair  = ${Math.max(1, Math.min(3, Math.round(settings.maxPositionsPerPair ?? 3)))};         // Per-pair cap (1..3)
input int    InpPairEntryCooldownSec = 12;         // Min seconds between stacked entries on same pair
input double InpMaxDailyDrawdownPct  = ${settings.maxDailyDrawdownPercent.toFixed(2)};

//--- Automatic TP / SL / Breakeven / Trailing / Profit Close
input double InpAutoTpPips           = ${settings.autoTpPips.toFixed(1)};
input double InpAutoSlPips           = ${settings.autoSlPips.toFixed(1)};
input bool   InpAutoBreakeven        = ${b(settings.autoBreakeven)};
input double InpBreakevenTriggerPips = ${settings.breakevenTriggerPips.toFixed(1)};
input bool   InpTrailingStopEnabled  = ${b(settings.trailingStopEnabled)};
input double InpTrailingStopPips     = ${settings.trailingStopPips.toFixed(1)};
input bool   InpAutoProfitClosing    = ${b(settings.autoProfitClosing)};
input double InpAutoProfitTargetUsd  = ${settings.autoProfitTargetUsd.toFixed(2)};

//--- Spread Rating & Confluence Gate
input bool   InpSpreadFilterEnabled  = ${b(settings.spreadFilterEnabled)};
input double InpMaxSpreadPips        = ${settings.maxSpreadPips.toFixed(2)};
input int    InpMinSignalStrength    = ${Math.max(60, Math.min(95, Math.round(settings.minSignalStrength)))};       // 80-90 strict A+ confluence filter

//--- Individual Strategy Modules
input bool   InpUseEmaRibbon         = ${b(settings.strategies.emaCrossover)};       // EMA 5 / 9 / 21 ribbon stack & cross
input bool   InpUseEma50Macro        = ${b(settings.strategies.ema50TrendFilter)};   // EMA 50 macro trend alignment
input bool   InpUseRsiConfirm        = ${b(settings.strategies.rsiConfirmation)};    // RSI 14 sweet-spot momentum
input bool   InpUseAtrFilter         = ${b(settings.strategies.atrVolatilityFilter)};// ATR 14 volatility filter
input bool   InpUseM1Structure       = ${b(settings.strategies.m1StructureConfirmation)}; // Strong M1 candle close
input bool   InpDirectionGuard       = ${b(settings.strategies.duplicateEntryGuard)}; // Keep 1-3 entries aligned same side

//--- Internal pair state
struct PairCtx {
   string   baseName;
   string   brokerSymbol;
   int      hEma5;
   int      hEma9;
   int      hEma21;
   int      hEma50;
   int      hRsi14;
   int      hAtr14;
   double   bid;
   double   ask;
   double   spreadPips;
   int      spreadPoints;
   string   spreadRating;
   bool     spreadAllowed;
   double   ema5;
   double   ema9;
   double   ema21;
   double   ema50;
   double   rsi14;
   double   atr14;
   string   trend;
   string   macroTrend;
   string   signal;
   int      strength;
   bool     m1Confirmed;
   string   volLabel;
   string   reason;
   datetime lastEntryTime;
};

PairCtx             g_pairs[];
int                 g_pairCount      = 0;
bool                g_botEnabled     = false;
string              g_botState       = "PAUSED";
double              g_dayBaseline    = 0.0;
int                 g_lastDayOfYear  = -1;
datetime            g_lastScanAt     = 0;
datetime            g_lastSyncAt     = 0;
string              g_hudPrefix      = "EMBOT_HUD_";
ENUM_ORDER_TYPE_FILLING g_tradeFilling = ORDER_FILLING_FOK;
uint                g_lastRetcode    = 0;
string              g_lastRetcodeDesc = "";

//+------------------------------------------------------------------+
//| Utility helpers                                                  |
//+------------------------------------------------------------------+
string TrimStr(string s) {
   StringTrimLeft(s);
   StringTrimRight(s);
   return s;
}

string JsonEscape(string s) {
   StringReplace(s, "\\\\", "\\\\\\\\");
   StringReplace(s, "\\"", "\\\\\\"");
   StringReplace(s, "\\r", " ");
   StringReplace(s, "\\n", " ");
   return s;
}

double GetPipSize(const string sym) {
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double point = SymbolInfoDouble(sym, SYMBOL_POINT);
   string upper = sym;
   StringToUpper(upper);
   if(StringFind(upper, "XAU") >= 0) return 0.1;     // Exness Gold: 1 pip = 0.10 (100 points at 3 digits)
   if(StringFind(upper, "BTC") >= 0) return 1.0;
   if(StringFind(upper, "ETH") >= 0) return 0.1;
   if(StringFind(upper, "US30") >= 0) return 1.0;
   if(digits == 5 || digits == 3) return point * 10.0;
   return point;
}

double GetAtrBaseline(const string sym) {
   string u = sym;
   StringToUpper(u);
   if(StringFind(u, "XAU") >= 0) return 1.45;
   if(StringFind(u, "BTC") >= 0) return 185.0;
   if(StringFind(u, "ETH") >= 0) return 9.8;
   if(StringFind(u, "US30") >= 0) return 42.0;
   if(StringFind(u, "GBPJPY") >= 0) return 0.115;
   if(StringFind(u, "JPY") >= 0) return 0.082;
   return 0.00045;
}

double GetRecommendedSpreadCap(const string sym) {
   string u = sym;
   StringToUpper(u);
   if(StringFind(u, "BTC") >= 0) return 35.0;
   if(StringFind(u, "ETH") >= 0) return 25.0;
   if(StringFind(u, "US30") >= 0) return 4.5;
   if(StringFind(u, "XAU") >= 0) return InpMaxSpreadPips;
   return InpMaxSpreadPips;
}

bool IsCryptoOrIndex(const string sym) {
   string u = sym;
   StringToUpper(u);
   return (StringFind(u, "BTC") >= 0 || StringFind(u, "ETH") >= 0 || StringFind(u, "US30") >= 0);
}

// Resolve Exness broker suffixes automatically (e.g. XAUUSD, XAUUSDm, XAUUSDc, XAUUSDz)
string ResolveBrokerSymbol(string wanted) {
   wanted = TrimStr(wanted);
   if(SymbolSelect(wanted, true)) return wanted;
   string suffixes[] = {"m", "c", "z", "r", ".a", ".pro", "_i"};
   for(int i = 0; i < ArraySize(suffixes); i++) {
      string candidate = wanted + suffixes[i];
      if(SymbolSelect(candidate, true)) return candidate;
   }
   int total = SymbolsTotal(false);
   for(int j = 0; j < total; j++) {
      string name = SymbolName(j, false);
      if(StringFind(name, wanted) == 0) {
         if(SymbolSelect(name, true)) return name;
      }
   }
   return wanted;
}

void ConfigureFillingMode(const string sym) {
   long filling = SymbolInfoInteger(sym, SYMBOL_FILLING_MODE);
   if((filling & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK)
      g_tradeFilling = ORDER_FILLING_FOK;
   else if((filling & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC)
      g_tradeFilling = ORDER_FILLING_IOC;
   else
      g_tradeFilling = ORDER_FILLING_RETURN;
}

bool TradeOpenMarket(const string sym, bool isBuy, double lots, double price, double sl, double tp, const string comment) {
   ConfigureFillingMode(sym);
   MqlTradeRequest req;
   MqlTradeResult  res;
   ZeroMemory(req);
   ZeroMemory(res);
   req.action       = TRADE_ACTION_DEAL;
   req.symbol       = sym;
   req.volume       = lots;
   req.type         = isBuy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   req.price        = price;
   req.sl           = sl;
   req.tp           = tp;
   req.deviation    = 20;
   req.magic        = InpMagicNumber;
   req.comment      = comment;
   req.type_filling = g_tradeFilling;
   bool ok = OrderSend(req, res);
   g_lastRetcode     = res.retcode;
   g_lastRetcodeDesc = res.comment;
   return (ok && (res.retcode == TRADE_RETCODE_DONE || res.retcode == TRADE_RETCODE_PLACED));
}

bool TradeModifyPosition(ulong ticket, const string sym, double sl, double tp) {
   MqlTradeRequest req;
   MqlTradeResult  res;
   ZeroMemory(req);
   ZeroMemory(res);
   req.action   = TRADE_ACTION_SLTP;
   req.position = ticket;
   req.symbol   = sym;
   req.sl       = sl;
   req.tp       = tp;
   req.magic    = InpMagicNumber;
   bool ok = OrderSend(req, res);
   g_lastRetcode     = res.retcode;
   g_lastRetcodeDesc = res.comment;
   return (ok && (res.retcode == TRADE_RETCODE_DONE || res.retcode == TRADE_RETCODE_NO_CHANGES));
}

bool TradeClosePosition(ulong ticket) {
   if(!PositionSelectByTicket(ticket)) return false;
   string sym   = PositionGetString(POSITION_SYMBOL);
   bool   isBuy = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY);
   double vol   = PositionGetDouble(POSITION_VOLUME);
   ConfigureFillingMode(sym);
   MqlTradeRequest req;
   MqlTradeResult  res;
   ZeroMemory(req);
   ZeroMemory(res);
   req.action       = TRADE_ACTION_DEAL;
   req.position     = ticket;
   req.symbol       = sym;
   req.volume       = vol;
   req.type         = isBuy ? ORDER_TYPE_SELL : ORDER_TYPE_BUY;
   req.price        = isBuy ? SymbolInfoDouble(sym, SYMBOL_BID) : SymbolInfoDouble(sym, SYMBOL_ASK);
   req.deviation    = 20;
   req.magic        = InpMagicNumber;
   req.type_filling = g_tradeFilling;
   bool ok = OrderSend(req, res);
   g_lastRetcode     = res.retcode;
   g_lastRetcodeDesc = res.comment;
   return (ok && (res.retcode == TRADE_RETCODE_DONE || res.retcode == TRADE_RETCODE_PLACED));
}

//+------------------------------------------------------------------+
//| Real Daily P&L (Closed Today + Floating)                         |
//+------------------------------------------------------------------+
double GetClosedTodayPnl() {
   MqlDateTime dt;
   TimeToStruct(TimeCurrent(), dt);
   dt.hour = 0; dt.min = 0; dt.sec = 0;
   datetime dayStart = StructToTime(dt);
   if(!HistorySelect(dayStart, TimeCurrent())) return 0.0;
   double total = 0.0;
   int deals = HistoryDealsTotal();
   for(int i = 0; i < deals; i++) {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0) continue;
      if((ulong)HistoryDealGetInteger(ticket, DEAL_MAGIC) != InpMagicNumber) continue;
      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      if(entry == DEAL_ENTRY_OUT || entry == DEAL_ENTRY_OUT_BY) {
         total += HistoryDealGetDouble(ticket, DEAL_PROFIT);
         total += HistoryDealGetDouble(ticket, DEAL_SWAP);
         total += HistoryDealGetDouble(ticket, DEAL_COMMISSION);
      }
   }
   return total;
}

double GetBotFloatingPnl() {
   double sum = 0.0;
   for(int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      sum += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
   }
   return sum;
}

int CountBotPositions(string symFilter = "", int dirFilter = -1) {
   int cnt = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      if(symFilter != "" && PositionGetString(POSITION_SYMBOL) != symFilter) continue;
      if(dirFilter >= 0 && (int)PositionGetInteger(POSITION_TYPE) != dirFilter) continue;
      cnt++;
   }
   return cnt;
}

void CloseAllBotPositions(const string reason) {
   for(int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      if(!TradeClosePosition(ticket)) {
         Print("EM BOT close failed #", ticket, " (", reason, ") retcode=", g_lastRetcode, " err=", GetLastError());
      }
   }
}

//+------------------------------------------------------------------+
//| Lot Sizing (Matches EM BOT App Auto / Fixed Formula)             |
//+------------------------------------------------------------------+
double CalculateOrderLots(const string sym, double slPips) {
   double minLot  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   double maxLot  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double stepLot = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   if(stepLot <= 0) stepLot = 0.01;

   double rawLots = InpFixedLotSize;
   if(InpAutoLotSizing) {
      double equity    = MathMax(100.0, AccountInfoDouble(ACCOUNT_EQUITY));
      double riskUsd   = equity * (MathMax(0.1, MathMin(10.0, InpRiskPercent)) / 100.0);
      double pipSize   = GetPipSize(sym);
      double tickValue = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
      double tickSize  = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
      if(tickValue > 0 && tickSize > 0 && slPips > 0) {
         double valuePerPipPerLot = (pipSize / tickSize) * tickValue;
         rawLots = riskUsd / MathMax(0.01, slPips * valuePerPipPerLot);
      }
   }
   rawLots = MathMax(minLot, MathMin(MathMin(maxLot, 2.5), rawLots));
   double normalized = MathFloor(rawLots / stepLot) * stepLot;
   return NormalizeDouble(MathMax(minLot, normalized), 2);
}

//+------------------------------------------------------------------+
//| Spread Rating & Confluence Evaluation (Exact App Parity)         |
//+------------------------------------------------------------------+
void EvaluatePair(PairCtx &p) {
   string sym = p.brokerSymbol;
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double point = SymbolInfoDouble(sym, SYMBOL_POINT);
   double pipSize = GetPipSize(sym);

   p.bid = SymbolInfoDouble(sym, SYMBOL_BID);
   p.ask = SymbolInfoDouble(sym, SYMBOL_ASK);
   if(p.bid <= 0 || p.ask <= 0) {
      p.signal = "HOLD";
      p.strength = 0;
      p.reason = "Waiting for quote";
      return;
   }

   p.spreadPips = (p.ask - p.bid) / pipSize;
   p.spreadPoints = (int)MathRound((p.ask - p.bid) / MathMax(point, 1e-8));
   double effLimit = IsCryptoOrIndex(sym) ? MathMax(InpMaxSpreadPips, GetRecommendedSpreadCap(sym)) : InpMaxSpreadPips;

   int spreadScore = 0;
   if(InpSpreadFilterEnabled && p.spreadPips > effLimit) {
      p.spreadRating = "BLOCKED";
      p.spreadAllowed = false;
      spreadScore = -25;
   } else {
      p.spreadAllowed = true;
      double ratio = p.spreadPips / MathMax(0.1, effLimit);
      if(ratio <= 0.60)      { p.spreadRating = "EXCELLENT"; spreadScore = 12; }
      else if(ratio <= 0.85) { p.spreadRating = "GOOD";      spreadScore = 7;  }
      else                   { p.spreadRating = "WIDE";      spreadScore = -6; }
   }

   // Copy EMA 5, EMA 9, EMA 21, EMA 50, RSI 14, ATR 14 (bar 1 = closed, bar 2 = prior)
   // Use dynamic arrays so ArraySetAsSeries works cleanly with zero MetaEditor warnings
   double bE5[], bE9[], bE21[], bE50[], bRsi[], bAtr[];
   ArraySetAsSeries(bE5, true);  ArraySetAsSeries(bE9, true);
   ArraySetAsSeries(bE21, true); ArraySetAsSeries(bE50, true);
   ArraySetAsSeries(bRsi, true); ArraySetAsSeries(bAtr, true);

   if(CopyBuffer(p.hEma5,  0, 1, 2, bE5)  < 2 ||
      CopyBuffer(p.hEma9,  0, 1, 2, bE9)  < 2 ||
      CopyBuffer(p.hEma21, 0, 1, 2, bE21) < 2 ||
      CopyBuffer(p.hEma50, 0, 1, 2, bE50) < 2 ||
      CopyBuffer(p.hRsi14, 0, 1, 1, bRsi) < 1 ||
      CopyBuffer(p.hAtr14, 0, 1, 1, bAtr) < 1) {
      p.signal = "HOLD";
      p.strength = 0;
      p.reason = "Loading M1 buffers";
      return;
   }

   MqlRates rates[];
   ArraySetAsSeries(rates, true);
   if(CopyRates(sym, PERIOD_M1, 1, 2, rates) < 2) {
      p.signal = "HOLD";
      p.strength = 0;
      p.reason = "Loading M1 candles";
      return;
   }

   p.ema5  = NormalizeDouble(bE5[0], digits);
   p.ema9  = NormalizeDouble(bE9[0], digits);
   p.ema21 = NormalizeDouble(bE21[0], digits);
   p.ema50 = NormalizeDouble(bE50[0], digits);
   p.rsi14 = NormalizeDouble(bRsi[0], 1);
   p.atr14 = NormalizeDouble(bAtr[0], digits);

   double atrRatio = p.atr14 / MathMax(GetAtrBaseline(sym), 1e-8);
   if(atrRatio < 0.65)      p.volLabel = "LOW";
   else if(atrRatio > 1.55) p.volLabel = "HIGH";
   else                     p.volLabel = "NORMAL";

   // Triple EMA 5 / 9 / 21 Ribbon
   bool bullRibbon   = (bE5[0] > bE9[0] && bE9[0] > bE21[0]);
   bool bearRibbon   = (bE5[0] < bE9[0] && bE9[0] < bE21[0]);
   double ribbonGap  = MathAbs(bE5[0] - bE21[0]);
   double minGap     = pipSize * 0.35;
   double ema5Slope  = bE5[0] - bE5[1];

   bool crossedUp   = (bE5[1] <= bE9[1] && bE5[0] > bE9[0] && bE5[0] >= bE21[0]);
   bool crossedDown = (bE5[1] >= bE9[1] && bE5[0] < bE9[0] && bE5[0] <= bE21[0]);

   p.trend = "RANGING";
   if((bullRibbon && ribbonGap >= minGap && ema5Slope >= -point * 5) || crossedUp)
      p.trend = "BULLISH";
   else if((bearRibbon && ribbonGap >= minGap && ema5Slope <= point * 5) || crossedDown)
      p.trend = "BEARISH";

   p.macroTrend = "RANGING";
   if(rates[0].close > bE50[0] && bE21[0] >= bE50[0] - pipSize * 0.5)
      p.macroTrend = "BULLISH";
   else if(rates[0].close < bE50[0] && bE21[0] <= bE50[0] + pipSize * 0.5)
      p.macroTrend = "BEARISH";

   double body  = MathAbs(rates[0].close - rates[0].open);
   double range = MathMax(point, rates[0].high - rates[0].low);
   bool strongBody = (body / range >= 0.38);
   bool m1Bull = (rates[0].close > rates[0].open && rates[0].close >= rates[1].close && strongBody);
   bool m1Bear = (rates[0].close < rates[0].open && rates[0].close <= rates[1].close && strongBody);

   int score = 26 + spreadScore;
   string why = p.spreadRating + " spread";

   // 2. EMA 5/9/21 Ribbon
   if(InpUseEmaRibbon) {
      if((crossedUp || crossedDown) && (bullRibbon || bearRibbon)) {
         score += 28;
         why += " | EMA5/9/21 Cross";
      } else if((bullRibbon || bearRibbon) && ribbonGap >= minGap) {
         score += 24;
         why += bullRibbon ? " | EMA5>9>21" : " | EMA5<9<21";
      } else if(crossedUp || crossedDown) {
         score += 18;
         why += " | EMA5/9 Cross";
      } else {
         score -= 8;
      }
   }

   // 3. EMA 50 Macro Filter
   if(InpUseEma50Macro) {
      if(p.trend != "RANGING" && p.macroTrend == p.trend)
         score += 14;
      else if(p.trend != "RANGING" && p.macroTrend != "RANGING" && p.macroTrend != p.trend)
         score -= 14;
   }

   // 4. RSI 14 Sweet-Spot
   if(InpUseRsiConfirm) {
      if(p.trend == "BULLISH" && p.rsi14 >= 50.0 && p.rsi14 <= 68.0) score += 14;
      else if(p.trend == "BEARISH" && p.rsi14 <= 50.0 && p.rsi14 >= 32.0) score += 14;
      else if(p.rsi14 > 72.0 || p.rsi14 < 28.0) score -= 12;
   }

   // 5. ATR Volatility Filter
   if(InpUseAtrFilter) {
      if(p.volLabel == "NORMAL")    score += 10;
      else if(p.volLabel == "HIGH") score += 2;
      else                          score -= 10;
   }

   // 6. M1 Structure Close
   p.m1Confirmed = (p.trend == "BULLISH" && m1Bull) || (p.trend == "BEARISH" && m1Bear);
   if(InpUseM1Structure && p.m1Confirmed) {
      score += 10;
      why += " | M1 OK";
   }

   p.strength = MathMax(10, MathMin(96, score));
   p.signal = "HOLD";
   if(p.spreadAllowed && p.trend == "BULLISH" && p.strength >= InpMinSignalStrength)
      p.signal = "BUY";
   else if(p.spreadAllowed && p.trend == "BEARISH" && p.strength >= InpMinSignalStrength)
      p.signal = "SELL";

   p.reason = why;
}

//+------------------------------------------------------------------+
//| Execute Trade & Manage Breakeven / Trailing / Drawdown           |
//+------------------------------------------------------------------+
void ManageOpenPositions() {
   // Check daily profit auto-closing
   if(InpAutoProfitClosing && CountBotPositions() > 0) {
      double floating = GetBotFloatingPnl();
      if(floating >= InpAutoProfitTargetUsd) {
         Print("EM BOT Auto Profit Close triggered: $", DoubleToString(floating, 2));
         CloseAllBotPositions("AUTO_PROFIT");
         return;
      }
   }

   for(int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;

      string sym     = PositionGetString(POSITION_SYMBOL);
      int    type    = (int)PositionGetInteger(POSITION_TYPE);
      double openP   = PositionGetDouble(POSITION_PRICE_OPEN);
      double curSL   = PositionGetDouble(POSITION_SL);
      double curTP   = PositionGetDouble(POSITION_TP);
      double pipSize = GetPipSize(sym);
      int    digits  = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double stops   = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_STOPS_LEVEL) * SymbolInfoDouble(sym, SYMBOL_POINT);
      double bid     = SymbolInfoDouble(sym, SYMBOL_BID);
      double ask     = SymbolInfoDouble(sym, SYMBOL_ASK);
      double curP    = (type == POSITION_TYPE_BUY) ? bid : ask;

      double profitPips = (type == POSITION_TYPE_BUY) ? (curP - openP) / pipSize : (openP - curP) / pipSize;
      double newSL = curSL;

      // Breakeven lock
      if(InpAutoBreakeven && profitPips >= InpBreakevenTriggerPips) {
         if(type == POSITION_TYPE_BUY && (curSL < openP || curSL == 0))
            newSL = NormalizeDouble(openP + pipSize * 0.2, digits);
         else if(type == POSITION_TYPE_SELL && (curSL > openP || curSL == 0))
            newSL = NormalizeDouble(openP - pipSize * 0.2, digits);
      }

      // Trailing stop
      if(InpTrailingStopEnabled && profitPips >= (InpTrailingStopPips + 4.0)) {
         double trail = (type == POSITION_TYPE_BUY)
            ? NormalizeDouble(curP - InpTrailingStopPips * pipSize, digits)
            : NormalizeDouble(curP + InpTrailingStopPips * pipSize, digits);
         if(type == POSITION_TYPE_BUY && (trail > newSL || newSL == 0))
            newSL = trail;
         else if(type == POSITION_TYPE_SELL && (trail < newSL || newSL == 0))
            newSL = trail;
      }

      if(MathAbs(newSL - curSL) > SymbolInfoDouble(sym, SYMBOL_POINT) * 2.0 && newSL > 0) {
         if(MathAbs(curP - newSL) >= stops) {
            if(!TradeModifyPosition(ticket, sym, newSL, curTP)) {
               Print("EM BOT modify failed #", ticket, " retcode=", g_lastRetcode);
            }
         }
      }
   }
}

void RunScannerAndTrade() {
   // Reset daily baseline at midnight broker time
   MqlDateTime dt;
   TimeToStruct(TimeCurrent(), dt);
   if(dt.day_of_year != g_lastDayOfYear) {
      g_lastDayOfYear = dt.day_of_year;
      g_dayBaseline = MathMax(1.0, AccountInfoDouble(ACCOUNT_BALANCE));
      if(g_botState == "DRAWDOWN_LOCKED") {
         g_botState = InpAutoStartTrading ? "RUNNING" : "PAUSED";
         g_botEnabled = InpAutoStartTrading;
      }
   }

   // Always scan all pairs & refresh HUD
   for(int i = 0; i < g_pairCount; i++) {
      EvaluatePair(g_pairs[i]);
   }
   g_lastScanAt = TimeCurrent();

   if(!g_botEnabled || g_botState != "RUNNING") return;

   // Check max daily drawdown protection
   double dailyPnl = GetClosedTodayPnl() + GetBotFloatingPnl();
   double ddPct = (dailyPnl < 0 && g_dayBaseline > 0) ? (-dailyPnl / g_dayBaseline) * 100.0 : 0.0;
   if(ddPct >= InpMaxDailyDrawdownPct) {
      g_botEnabled = false;
      g_botState = "DRAWDOWN_LOCKED";
      Print("EM BOT Drawdown Guard triggered: ", DoubleToString(ddPct, 2), "% >= ", InpMaxDailyDrawdownPct, "%");
      return;
   }

   int globalOpen = CountBotPositions();
   int globalCap  = MathMax(1, MathMin(10, InpMaxOpenTrades));
   int perPairCap = MathMax(1, MathMin(3, InpMaxPositionsPerPair));
   if(globalOpen >= globalCap) return;

   // Select strongest eligible setup
   int bestIdx = -1;
   int bestScore = -1;
   for(int j = 0; j < g_pairCount; j++) {
      if(g_pairs[j].signal != "BUY" && g_pairs[j].signal != "SELL") continue;
      int symOpen = CountBotPositions(g_pairs[j].brokerSymbol);
      if(symOpen >= perPairCap) continue;
      if(symOpen > 0 && (TimeCurrent() - g_pairs[j].lastEntryTime) < InpPairEntryCooldownSec) continue;

      int wantDir = (g_pairs[j].signal == "BUY") ? POSITION_TYPE_BUY : POSITION_TYPE_SELL;
      int oppDir  = (wantDir == POSITION_TYPE_BUY) ? POSITION_TYPE_SELL : POSITION_TYPE_BUY;
      if(InpDirectionGuard && CountBotPositions(g_pairs[j].brokerSymbol, oppDir) > 0) continue;

      if(g_pairs[j].strength > bestScore) {
         bestScore = g_pairs[j].strength;
         bestIdx = j;
      }
   }

   if(bestIdx < 0) return;

   string sym    = g_pairs[bestIdx].brokerSymbol;
   bool   isBuy  = (g_pairs[bestIdx].signal == "BUY");
   int    digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double pipSz  = GetPipSize(sym);
   double entry  = isBuy ? SymbolInfoDouble(sym, SYMBOL_ASK) : SymbolInfoDouble(sym, SYMBOL_BID);
   double sl     = NormalizeDouble(isBuy ? entry - InpAutoSlPips * pipSz : entry + InpAutoSlPips * pipSz, digits);
   double tp     = NormalizeDouble(isBuy ? entry + InpAutoTpPips * pipSz : entry - InpAutoTpPips * pipSz, digits);
   double lots   = CalculateOrderLots(sym, InpAutoSlPips);

   string comment = StringFormat("EMBOT_%d_%d%%", CountBotPositions(sym) + 1, g_pairs[bestIdx].strength);
   bool ok = TradeOpenMarket(sym, isBuy, lots, entry, sl, tp, comment);

   if(ok) {
      g_pairs[bestIdx].lastEntryTime = TimeCurrent();
      Print("EM BOT ", g_pairs[bestIdx].signal, " ", sym, " lots=", lots,
            " strength=", g_pairs[bestIdx].strength, "% (", g_pairs[bestIdx].reason, ")");
   } else {
      Print("EM BOT order failed ", sym, " retcode=", g_lastRetcode, " ", g_lastRetcodeDesc);
   }
}

//+------------------------------------------------------------------+
//| On-Chart Black & Gold Scanner HUD                                |
//+------------------------------------------------------------------+
void HudRect(string name, int x, int y, int w, int h, color bg, color border) {
   string id = g_hudPrefix + name;
   if(ObjectFind(0, id) < 0) {
      if(!ObjectCreate(0, id, OBJ_RECTANGLE_LABEL, 0, 0, 0)) return;
      ObjectSetInteger(0, id, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, id, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, id, OBJPROP_HIDDEN, true);
   }
   ObjectSetInteger(0, id, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, id, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, id, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, id, OBJPROP_YSIZE, h);
   ObjectSetInteger(0, id, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, id, OBJPROP_COLOR, border);
   ObjectSetInteger(0, id, OBJPROP_BORDER_TYPE, BORDER_FLAT);
}

void HudLabel(string name, int x, int y, string text, color clr, int size = 8, bool bold = false) {
   string id = g_hudPrefix + name;
   if(ObjectFind(0, id) < 0) {
      if(!ObjectCreate(0, id, OBJ_LABEL, 0, 0, 0)) return;
      ObjectSetInteger(0, id, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, id, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, id, OBJPROP_HIDDEN, true);
   }
   ObjectSetInteger(0, id, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, id, OBJPROP_YDISTANCE, y);
   ObjectSetString(0, id, OBJPROP_TEXT, text);
   ObjectSetString(0, id, OBJPROP_FONT, bold ? "Arial Bold" : "Consolas");
   ObjectSetInteger(0, id, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, id, OBJPROP_COLOR, clr);
}

void DeleteHud() {
   ObjectsDeleteAll(0, g_hudPrefix);
}

void DrawHud() {
   if(!InpShowHudPanel) return;
   color cObsidian = C'11,12,16';
   color cBrdGold  = C'212,175,55';
   color cGold     = C'229,193,88';
   color cWhite    = C'244,241,234';
   color cMuted    = C'140,140,150';
   color cGreen    = C'16,185,129';
   color cRed      = C'239,68,68';

   int panelH = 122 + g_pairCount * 18;
   int nextScan = MathMax(0, InpScanIntervalSec - (int)(TimeCurrent() - g_lastScanAt));
   double dailyPnl = GetClosedTodayPnl() + GetBotFloatingPnl();

   HudRect("BG", 12, 18, 468, panelH, cObsidian, cBrdGold);
   HudLabel("TITLE", 24, 28, "EM BOT v7.0  |  M1 SCANNER  (EMA 5 / 9 / 21)", cGold, 9, true);
   HudLabel("STATE", 24, 48,
      StringFormat("State: %s   Next Scan: %ds   Gate: %d%%   PerPair: %d",
         g_botState, nextScan, InpMinSignalStrength, InpMaxPositionsPerPair),
      (g_botState == "RUNNING" ? cGreen : cGold), 8);

   HudLabel("ACC", 24, 66,
      StringFormat("Bal: $%.2f  Eq: $%.2f  Day: %s$%.2f  Open: %d/%d",
         AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY),
         (dailyPnl >= 0 ? "+" : ""), dailyPnl,
         CountBotPositions(), InpMaxOpenTrades),
      (dailyPnl >= 0 ? cWhite : cRed), 8);

   HudLabel("HDR", 24, 90, "PAIR      BID         SPR(RATE)   EMA5/9/21  RSI   SIG%   POS", cMuted, 7);

   for(int i = 0; i < g_pairCount; i++) {
      int y = 108 + i * 18;
      int digs = (int)SymbolInfoInteger(g_pairs[i].brokerSymbol, SYMBOL_DIGITS);
      int posCnt = CountBotPositions(g_pairs[i].brokerSymbol);
      color sigClr = (g_pairs[i].signal == "BUY") ? cGreen : (g_pairs[i].signal == "SELL" ? cRed : cGold);
      string sprShort = StringSubstr(g_pairs[i].spreadRating, 0, 3);
      string line = StringFormat("%-9s %-11s %4.1fp(%s)  %-9s %4.1f  %-4s%2d%% %d/%d",
         g_pairs[i].baseName,
         DoubleToString(g_pairs[i].bid, digs),
         g_pairs[i].spreadPips, sprShort,
         g_pairs[i].trend,
         g_pairs[i].rsi14,
         g_pairs[i].signal, g_pairs[i].strength,
         posCnt, InpMaxPositionsPerPair);
      HudLabel("ROW_" + IntegerToString(i), 24, y, line, sigClr, 7);
   }
   ChartRedraw(0);
}

//+------------------------------------------------------------------+
//| Secure Bidirectional Sync with EM BOT Mobile App Server          |
//+------------------------------------------------------------------+
void ProcessRemoteCommands(const string json) {
   if(StringFind(json, "EMERGENCY_STOP") >= 0) {
      g_botEnabled = false;
      g_botState = "EMERGENCY_STOPPED";
      CloseAllBotPositions("EMERGENCY_STOP");
      Print("EM BOT: Remote EMERGENCY_STOP executed.");
   } else if(StringFind(json, "\\"START\\"") >= 0) {
      g_botEnabled = true;
      g_botState = "RUNNING";
      Print("EM BOT: Remote START received.");
   } else if(StringFind(json, "\\"PAUSE\\"") >= 0) {
      g_botEnabled = false;
      g_botState = "PAUSED";
      Print("EM BOT: Remote PAUSE received.");
   } else if(StringFind(json, "\\"STOP\\"") >= 0) {
      g_botEnabled = false;
      g_botState = "STOPPED";
      Print("EM BOT: Remote STOP received.");
   } else if(StringFind(json, "\\"TOGGLE_BOT\\"") >= 0) {
      if(StringFind(json, "\\"enabled\\":true") >= 0) {
         g_botEnabled = true; g_botState = "RUNNING";
      } else if(StringFind(json, "\\"enabled\\":false") >= 0) {
         g_botEnabled = false; g_botState = "PAUSED";
      }
   }
}

void SyncWithBridgeServer() {
   static bool warnedSecret = false;
   if(!InpEnableBridgeSync) return;
   if(StringLen(InpBridgeSecret) < 12) {
      if(!warnedSecret) {
         warnedSecret = true;
         Print("EM BOT Sync paused: paste your 12+ char MT5_BRIDGE_SECRET into InpBridgeSecret.");
      }
      return;
   }
   string headers = "Content-Type: application/json\\r\\nAuthorization: Bearer " + InpBridgeSecret + "\\r\\n";

   // Build real positions JSON
   string posJson = "[";
   bool firstPos = true;
   for(int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      int digs = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      string dir = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "BUY" : "SELL";
      double curP = (dir == "BUY") ? SymbolInfoDouble(sym, SYMBOL_BID) : SymbolInfoDouble(sym, SYMBOL_ASK);
      if(!firstPos) posJson += ",";
      firstPos = false;
      posJson += StringFormat(
         "{\\"ticket\\":\\"%I64u\\",\\"symbol\\":\\"%s\\",\\"direction\\":\\"%s\\",\\"lots\\":%.2f,\\"openPrice\\":%s,\\"currentPrice\\":%s,\\"sl\\":%s,\\"tp\\":%s,\\"pnl\\":%.2f}",
         ticket, JsonEscape(sym), dir,
         PositionGetDouble(POSITION_VOLUME),
         DoubleToString(PositionGetDouble(POSITION_PRICE_OPEN), digs),
         DoubleToString(curP, digs),
         DoubleToString(PositionGetDouble(POSITION_SL), digs),
         DoubleToString(PositionGetDouble(POSITION_TP), digs),
         PositionGetDouble(POSITION_PROFIT)
      );
   }
   posJson += "]";

   // Build real quotes JSON (only send initialized positive quotes)
   string qJson = "[";
   bool firstQ = true;
   for(int q = 0; q < g_pairCount; q++) {
      if(g_pairs[q].bid <= 0 || g_pairs[q].ask < g_pairs[q].bid) continue;
      int d = (int)SymbolInfoInteger(g_pairs[q].brokerSymbol, SYMBOL_DIGITS);
      if(!firstQ) qJson += ",";
      firstQ = false;
      qJson += StringFormat("{\\"symbol\\":\\"%s\\",\\"bid\\":%s,\\"ask\\":%s}",
         JsonEscape(g_pairs[q].baseName),
         DoubleToString(g_pairs[q].bid, d),
         DoubleToString(g_pairs[q].ask, d));
   }
   qJson += "]";

   double dailyPnl = GetClosedTodayPnl() + GetBotFloatingPnl();
   string payload =
      "{\\"broker\\":\\"" + JsonEscape(AccountInfoString(ACCOUNT_COMPANY)) + "\\"," +
      "\\"server\\":\\"" + JsonEscape(AccountInfoString(ACCOUNT_SERVER)) + "\\"," +
      "\\"accountNumber\\":\\"" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "\\"," +
      "\\"currency\\":\\"" + JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)) + "\\"," +
      "\\"leverage\\":\\"1:" + IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE)) + "\\"," +
      "\\"balance\\":" + DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 2) + "," +
      "\\"equity\\":" + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 2) + "," +
      "\\"margin\\":" + DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN), 2) + "," +
      "\\"freeMargin\\":" + DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN_FREE), 2) + "," +
      "\\"dailyPnl\\":" + DoubleToString(dailyPnl, 2) + "," +
      "\\"totalOpenTrades\\":" + IntegerToString(CountBotPositions()) + "," +
      "\\"botEnabled\\":" + (g_botEnabled ? "true" : "false") + "," +
      "\\"botState\\":\\"" + g_botState + "\\"," +
      "\\"positions\\":" + posJson + "," +
      "\\"quotes\\":" + qJson + "}";

   uchar uData[];
   int bytes = StringToCharArray(payload, uData, 0, WHOLE_ARRAY, CP_UTF8);
   if(bytes <= 1) return;
   int bodyLen = bytes - 1;
   char data[];
   ArrayResize(data, bodyLen);
   for(int bi = 0; bi < bodyLen; bi++) data[bi] = (char)uData[bi];

   char result[];
   string respHeaders;
   int res = WebRequest("POST", InpBridgeUrl, headers, 5000, data, result, respHeaders);
   if(res == 200) {
      int rLen = ArraySize(result);
      uchar uRes[];
      ArrayResize(uRes, rLen);
      for(int ri = 0; ri < rLen; ri++) uRes[ri] = (uchar)result[ri];
      string body = CharArrayToString(uRes, 0, WHOLE_ARRAY, CP_UTF8);
      ProcessRemoteCommands(body);
   } else if(res == -1) {
      Print("EM BOT WebRequest blocked (err=", GetLastError(), ") - whitelist base URL in MT5 > Tools > Options > Expert Advisors.");
   } else {
      Print("EM BOT Sync HTTP ", res);
   }
}

//+------------------------------------------------------------------+
//| Lifecycle: OnInit / OnDeinit / OnTimer / OnTick                  |
//+------------------------------------------------------------------+
int OnInit() {
   string raw[];
   int count = StringSplit(InpPairs, ',', raw);
   if(count <= 0) {
      Print("EM BOT: InpPairs is empty.");
      return(INIT_FAILED);
   }
   ArrayResize(g_pairs, count);
   g_pairCount = 0;

   for(int i = 0; i < count; i++) {
      string base = TrimStr(raw[i]);
      if(StringLen(base) < 3) continue;
      string bSym = ResolveBrokerSymbol(base);
      int h5  = iMA(bSym, PERIOD_M1, 5,  0, MODE_EMA, PRICE_CLOSE);
      int h9  = iMA(bSym, PERIOD_M1, 9,  0, MODE_EMA, PRICE_CLOSE);
      int h21 = iMA(bSym, PERIOD_M1, 21, 0, MODE_EMA, PRICE_CLOSE);
      int h50 = iMA(bSym, PERIOD_M1, 50, 0, MODE_EMA, PRICE_CLOSE);
      int hRs = iRSI(bSym, PERIOD_M1, 14, PRICE_CLOSE);
      int hAt = iATR(bSym, PERIOD_M1, 14);
      if(h5 == INVALID_HANDLE || h9 == INVALID_HANDLE || h21 == INVALID_HANDLE ||
         h50 == INVALID_HANDLE || hRs == INVALID_HANDLE || hAt == INVALID_HANDLE) {
         Print("EM BOT: Skipping unavailable symbol ", base, " (resolved=", bSym, ")");
         continue;
      }
      g_pairs[g_pairCount].baseName      = base;
      g_pairs[g_pairCount].brokerSymbol  = bSym;
      g_pairs[g_pairCount].hEma5         = h5;
      g_pairs[g_pairCount].hEma9         = h9;
      g_pairs[g_pairCount].hEma21        = h21;
      g_pairs[g_pairCount].hEma50        = h50;
      g_pairs[g_pairCount].hRsi14        = hRs;
      g_pairs[g_pairCount].hAtr14        = hAt;
      g_pairs[g_pairCount].spreadRating  = "GOOD";
      g_pairs[g_pairCount].signal        = "HOLD";
      g_pairs[g_pairCount].trend         = "RANGING";
      g_pairs[g_pairCount].macroTrend    = "RANGING";
      g_pairs[g_pairCount].volLabel      = "NORMAL";
      g_pairs[g_pairCount].lastEntryTime = 0;
      g_pairCount++;
   }

   if(g_pairCount == 0) {
      Print("EM BOT: No valid symbols loaded. Check InpPairs.");
      return(INIT_FAILED);
   }

   MqlDateTime dt;
   TimeToStruct(TimeCurrent(), dt);
   g_lastDayOfYear = dt.day_of_year;
   g_dayBaseline = MathMax(1.0, AccountInfoDouble(ACCOUNT_BALANCE));
   g_botEnabled = InpAutoStartTrading;
   g_botState   = InpAutoStartTrading ? "RUNNING" : "PAUSED";

   if(!EventSetTimer(1)) {
      Print("EM BOT: EventSetTimer failed err=", GetLastError());
      return(INIT_FAILED);
   }
   RunScannerAndTrade();
   DrawHud();
   Print("EM BOT v7.0 initialized with ", g_pairCount, " Exness pairs (EMA 5/9/21 + EMA 50 + RSI 14 + ATR 14).");
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason) {
   EventKillTimer();
   for(int i = 0; i < g_pairCount; i++) {
      IndicatorRelease(g_pairs[i].hEma5);
      IndicatorRelease(g_pairs[i].hEma9);
      IndicatorRelease(g_pairs[i].hEma21);
      IndicatorRelease(g_pairs[i].hEma50);
      IndicatorRelease(g_pairs[i].hRsi14);
      IndicatorRelease(g_pairs[i].hAtr14);
   }
   DeleteHud();
}

void OnTick() {
   ManageOpenPositions();
}

void OnTimer() {
   ManageOpenPositions();

   datetime now = TimeCurrent();
   if((now - g_lastScanAt) >= InpScanIntervalSec) {
      RunScannerAndTrade();
   }
   if((now - g_lastSyncAt) >= InpSyncSeconds) {
      g_lastSyncAt = now;
      SyncWithBridgeServer();
   }
   DrawHud();
}
`;
}
