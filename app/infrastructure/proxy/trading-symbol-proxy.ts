import type { ITradingSymbolProxy } from '~/domain/interface/i-trading-symbol-proxy'
import { TradingSymbol } from '~/domain/models/entities/trading-symbol'
import { FALLBACK_MARKET, MARKETS } from '~/domain/models/vo/market-vo'
import { BackendApiProxy } from '~/infrastructure/proxy/backend-api-proxy'
import { ShortTtlCache } from '~/infrastructure/proxy/short-ttl-cache'

const TRADING_SYMBOLS_ENDPOINT = '/trading-symbols'
const TRADING_SYMBOLS_CACHE_TTL_MILLISECONDS = 60_000

/**
 * 後端回傳的原始 wire 形狀，只存在於本檔內，不外流進 domain。
 */
type TradingSymbolWire = {
  symbol: string
  displayName: string
  market: string
  isWatched: boolean
  isWithinTradingSession: boolean
  hasTradingSession: boolean
  hasLiveUpdates: boolean
}

/** Proxy：唯一允許出現 $fetch 的地方，負責把 wire 形狀收乾淨再往 domain 送。 */
export class TradingSymbolProxy extends BackendApiProxy implements ITradingSymbolProxy {
  private readonly cache = new ShortTtlCache<TradingSymbol[]>(TRADING_SYMBOLS_CACHE_TTL_MILLISECONDS)

  async findTradingSymbols(signal?: AbortSignal): Promise<TradingSymbol[]> {
    return this.cache.getOrLoad(async (sharedSignal) => {
      const tradingSymbolWires
        = await this.requestBackend<TradingSymbolWire[]>(TRADING_SYMBOLS_ENDPOINT, { signal: sharedSignal })

      return tradingSymbolWires.map(tradingSymbolWire => new TradingSymbol(
        tradingSymbolWire.symbol,
        // 後端沒回這一項（舊版本）時當成沒有名字，不是當成壞掉。
        tradingSymbolWire.displayName ?? '',
        // 認不得的市場名稱不讓整檔消失——它仍然挑得到，只是暫時歸在預設的那個市場。
        MARKETS.find(market => market.value === tradingSymbolWire.market) ?? FALLBACK_MARKET,
        tradingSymbolWire.isWatched,
        tradingSymbolWire.isWithinTradingSession,
        tradingSymbolWire.hasTradingSession,
        tradingSymbolWire.hasLiveUpdates,
      ))
    }, signal)
  }

  invalidateCache(): void {
    this.cache.invalidate()
  }
}
