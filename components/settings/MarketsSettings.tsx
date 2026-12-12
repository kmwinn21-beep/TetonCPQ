'use client';

/**
 * Settings → Markets: the markets the price book knows, which ones deals can be priced in (Live), and how many
 * people and deals are in each. Switching a market live comes with per-market pricing; for now the US is the only
 * live market and the rest keep reference prices in the price book.
 */
import { formatMarketPrice } from '@/lib/pricing/markets';
import type { MarketRow } from '@/lib/data/markets';

const Code = ({ code, on }: { code: string; on?: boolean }) => (
  <span className={`inline-grid place-items-center min-w-[30px] h-[22px] px-1.5 rounded-md border text-[10.5px] font-extrabold tracking-wide ${on ? 'bg-teton-ink text-white border-teton-ink' : 'bg-white border-[#D9D4CA] text-teton-ink'}`}>{code}</span>
);

export function MarketsSettings({ markets }: { markets: MarketRow[] }) {
  const live = markets.filter((m) => m.status === 'live');
  return (
    <div className="pb-24">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Markets</h1>
        <p className="text-sm text-teton-ui-gray max-w-3xl">
          Every deal belongs to one market and is priced in its currency. Deals can only be priced in a <b className="text-teton-ink font-semibold">Live</b> market; the others keep their reference prices in the price book. Each person’s home market and the markets they can see are set in Users.
        </p>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="m-stack w-full text-sm sm:min-w-[720px]">
          <thead className="bg-teton-almost-white text-left text-xs text-teton-dark-gray">
            <tr>
              <th className="px-4 py-2.5 font-medium">Market</th>
              <th className="px-4 py-2.5 font-medium">Currency</th>
              <th className="px-4 py-2.5 font-medium">Prices show as</th>
              <th className="px-4 py-2.5 font-medium text-right">People</th>
              <th className="px-4 py-2.5 font-medium text-right">Deals</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => (
              <tr key={m.code} className="border-t border-teton-off-white">
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-2.5 font-medium">
                    <Code code={m.code} on={m.status === 'live'} />
                    {m.name}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Currency</span>
                  {m.currency}
                </td>
                <td className="px-4 py-3 tabular-nums">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Prices show as</span>
                  {formatMarketPrice(m.code, 1450)}
                </td>
                <td className="px-4 py-3 sm:text-right tabular-nums">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">People (home)</span>
                  {m.people}
                </td>
                <td className="px-4 py-3 sm:text-right tabular-nums">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Deals</span>
                  {m.deals}
                </td>
                <td className="px-4 py-3">
                  {m.status === 'live' ? (
                    <span className="inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#E6F4EC] text-[#1E7A4C]">Live</span>
                  ) : (
                    <span className="inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#ECEEF1] text-[#4A5563]">Reference only</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-teton-ui-gray max-w-3xl">
        {live.length === 1 ? `${live[0].name} is the only live market.` : `${live.length} live markets.`} Switching another market live (after its prices, cost book and ROI figures are ready) arrives with per-market pricing.
      </p>
    </div>
  );
}
