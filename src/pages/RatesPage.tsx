import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import { RateCard, RateItem, rateCardAPI } from '../lib/api';

const FALLBACK_RATES: RateCard[] = [
  { id: -1, title: 'Normal Air (GZ)', description: 'Standard air shipping from Guangzhou.', origin_country: 'CHINA', destination_country: 'NIGERIA', is_two_way: false, service_type: 'Shipping', mode_of_shipment: 'Normal Air (GZ)', rate_items: [{ country: 'CHINA', amount_per_kg: '9.6 USD', mode_of_shipment: 'Normal Air (GZ)', delivery_timeline: '6-8 days', item_name: 'Normal Air (GZ)', timeline: '6-8 days', rate: '9.6 USD', customs: '1050 NGN', unit: 'per kg', notes: '' }], display_order: 1, created_at: '', updated_at: '' },
  { id: -2, title: 'Sensitive Air (HK)', description: 'Sensitive goods air shipping via Hong Kong.', origin_country: 'CHINA', destination_country: 'NIGERIA', is_two_way: false, service_type: 'Shipping', mode_of_shipment: 'Sensitive Air (HK)', rate_items: [{ country: 'CHINA', amount_per_kg: '11 USD', mode_of_shipment: 'Sensitive Air (HK)', delivery_timeline: '21 days', item_name: 'Sensitive Air (HK)', timeline: '21 days', rate: '11 USD', customs: '1050 NGN', unit: 'per kg', notes: '' }], display_order: 2, created_at: '', updated_at: '' },
  { id: -3, title: 'Passenger Express', description: 'Fast passenger-based express route.', origin_country: 'CHINA', destination_country: 'NIGERIA', is_two_way: false, service_type: 'Shipping', mode_of_shipment: 'Passenger Express', rate_items: [{ country: 'CHINA', amount_per_kg: '15 USD', mode_of_shipment: 'Passenger Express', delivery_timeline: '48 hours', item_name: 'Passenger Express', timeline: '48 hours', rate: '15 USD', customs: '1500 NGN', unit: 'per kg', notes: '' }], display_order: 3, created_at: '', updated_at: '' },
  { id: -4, title: 'Passenger Gadget Express', description: 'Gadget-focused passenger express pricing.', origin_country: 'CHINA', destination_country: 'NIGERIA', is_two_way: false, service_type: 'Shipping', mode_of_shipment: 'Passenger Gadget Express', rate_items: [{ country: 'CHINA', amount_per_kg: '35000 NGN', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'Brand new phones in a pack', timeline: '', rate: '35000 NGN', customs: '', unit: 'per piece', notes: '' }, { country: 'CHINA', amount_per_kg: '23000 NGN', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'Used phones not in pack', timeline: '', rate: '23000 NGN', customs: '', unit: 'per piece', notes: '' }, { country: 'CHINA', amount_per_kg: '30000 NGN', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'iPads / Tablets', timeline: '', rate: '30000 NGN', customs: '', unit: 'per piece', notes: '' }, { country: 'CHINA', amount_per_kg: '45000 NGN', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'Laptops not in pack', timeline: '', rate: '45000 NGN', customs: '', unit: 'per piece', notes: '' }, { country: 'CHINA', amount_per_kg: '15 USD', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'Laptops in pack', timeline: '', rate: '15 USD', customs: '1500 NGN', unit: 'per kg', notes: '' }, { country: 'CHINA', amount_per_kg: '+8000 NGN', mode_of_shipment: 'Passenger Gadget Express', delivery_timeline: '', item_name: 'New-release iPhone / Samsung models', timeline: '', rate: '+8000 NGN', customs: '', unit: 'per piece', notes: 'Surcharge' }], display_order: 4, created_at: '', updated_at: '' }
];

type Line = {
  item_name: string;
  rate: string;
  unit: string;
  customs: string;
  timeline: string;
  notes: string;
};

type ParsedMoney = {
  amount: number;
  currency: 'USD' | 'NGN' | 'UNKNOWN';
};

const normalizeItem = (item: RateItem): Line => ({
  item_name: item.item_name || item.route || 'Rate line',
  rate: String(item.rate || item.amount_per_kg || ''),
  unit: item.unit || '',
  customs: item.customs ? String(item.customs) : '',
  timeline: item.timeline || item.delivery_timeline || '',
  notes: item.notes || ''
});

const parseMoney = (raw: string): ParsedMoney | null => {
  if (!raw) return null;
  const amountMatch = raw.match(/-?\d+(\.\d+)?/);
  if (!amountMatch) return null;

  const amount = Number(amountMatch[0]);
  if (!Number.isFinite(amount)) return null;

  const upper = raw.toUpperCase();
  if (upper.includes('USD')) return { amount, currency: 'USD' };
  if (upper.includes('NGN') || upper.includes('NAIRA')) return { amount, currency: 'NGN' };
  return { amount, currency: 'UNKNOWN' };
};

const formatNgn = (value: number): string =>
  `₦${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatUsd = (value: number): string =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const RatesPage = () => {
  const [rateCards, setRateCards] = useState<RateCard[]>(FALLBACK_RATES);
  const [selectedCard, setSelectedCard] = useState<RateCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weightKg, setWeightKg] = useState('1');
  const [usdToNgnRate, setUsdToNgnRate] = useState('');

  useEffect(() => {
    loadRateCards();
  }, []);

  const loadRateCards = async () => {
    try {
      setLoading(true);
      const cards = await rateCardAPI.getAllRateCards();
      const valid = Array.isArray(cards) ? cards : [];
      setRateCards(valid.length ? valid.sort((a, b) => a.display_order - b.display_order) : FALLBACK_RATES);
      setError(null);
    } catch (err) {
      console.error(err);
      setRateCards(FALLBACK_RATES);
      setError(null);
    } finally {
      setLoading(false);
    }
  };

  const selectedLines = useMemo(() => (selectedCard?.rate_items || []).map(normalizeItem), [selectedCard]);

  if (loading) return <div className="min-h-screen bg-gray-50 p-8">Loading rates...</div>;
  if (error) return <div className="min-h-screen bg-gray-50 p-8 text-red-700">{error}</div>;

  if (selectedCard) {
    return (
      <div className="min-h-screen bg-gray-50 py-10">
        <div className="max-w-6xl mx-auto px-4">
          <button onClick={() => setSelectedCard(null)} className="mb-5 inline-flex items-center border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-100">
            <ChevronLeftIcon className="h-4 w-4 mr-1" /> Back to services
          </button>

          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <h1 className="text-3xl font-bold text-gray-900">{selectedCard.title}</h1>
            {selectedCard.description && <p className="text-gray-600 mt-2">{selectedCard.description}</p>}

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Goods weight (kg)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  placeholder="e.g. 1"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Current dollar rate (USD to NGN)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={usdToNgnRate}
                  onChange={(e) => setUsdToNgnRate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  placeholder="e.g. 1600"
                />
              </div>
            </div>

            <div className="mt-6 space-y-3">
              {selectedLines.map((line, idx) => (
                <div key={idx} className="border border-gray-200 rounded-lg p-4 space-y-3">
                  <h3 className="font-semibold text-gray-900">{line.item_name}</h3>
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    <span className="bg-primary-50 text-primary-700 px-2 py-1 rounded-md font-semibold">{line.rate}{line.unit ? ` / ${line.unit}` : ''}</span>
                    {line.customs && <span className="bg-orange-50 text-orange-700 px-2 py-1 rounded-md">Customs: {line.customs}</span>}
                    {line.timeline && <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded-md">{line.timeline}</span>}
                    {line.notes && <span className="bg-gray-100 text-gray-700 px-2 py-1 rounded-md">{line.notes}</span>}
                  </div>

                  {(() => {
                    const rateData = parseMoney(line.rate);
                    const customsData = parseMoney(line.customs);
                    const kgUnit = line.unit.toLowerCase().includes('kg');
                    const weight = Number(weightKg);
                    const dollarRate = Number(usdToNgnRate);

                    const validWeight = Number.isFinite(weight) && weight > 0;
                    const validDollarRate = Number.isFinite(dollarRate) && dollarRate > 0;
                    const canConvertRate = rateData?.currency === 'NGN' || (rateData?.currency === 'USD' && validDollarRate);
                    const canConvertCustoms = !customsData || customsData.currency === 'NGN' || (customsData.currency === 'USD' && validDollarRate);
                    const canCalculate = kgUnit && !!rateData && validWeight && canConvertRate && canConvertCustoms;

                    if (!kgUnit) {
                      return <p className="text-xs text-gray-500">Calculator works for per-kg lines only.</p>;
                    }

                    if (!canCalculate) {
                      return <p className="text-xs text-gray-500">Enter a valid kg value and dollar rate to calculate total.</p>;
                    }

                    const freightUsd = rateData.currency === 'USD' ? weight * rateData.amount : null;
                    const freightNgn = rateData.currency === 'USD' ? (freightUsd as number) * dollarRate : weight * rateData.amount;
                    const customsNgn = customsData
                      ? customsData.currency === 'USD'
                        ? weight * customsData.amount * dollarRate
                        : weight * customsData.amount
                      : 0;
                    const totalNgn = freightNgn + customsNgn;

                    return (
                      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm space-y-1">
                        <p className="font-semibold text-gray-900">Estimated total</p>
                        {freightUsd !== null && <p className="text-gray-700">Freight: {formatUsd(freightUsd)}</p>}
                        <p className="text-gray-700">Freight (NGN): {formatNgn(freightNgn)}</p>
                        <p className="text-gray-700">Customs (NGN): {formatNgn(customsNgn)}</p>
                        <p className="font-semibold text-gray-900">Total (NGN): {formatNgn(totalNgn)}</p>
                      </div>
                    );
                  })()}
                </div>
              ))}
              {selectedLines.length === 0 && <p className="text-gray-500">No pricing lines.</p>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10">
      <div className="max-w-7xl mx-auto px-4">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Shipping Rates</h1>
          <p className="text-gray-600">Choose a service to see the full pricing breakdown.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rateCards.map((card) => {
            const first = card.rate_items?.[0] ? normalizeItem(card.rate_items[0]) : null;
            return (
              <button key={card.id} onClick={() => setSelectedCard(card)} className="text-left bg-white border border-gray-200 rounded-xl p-5 hover:border-primary-400 transition-colors">
                <h2 className="text-xl font-semibold text-gray-900">{card.title}</h2>
                {card.description && <p className="text-sm text-gray-600 mt-2">{card.description}</p>}
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <span className="bg-gray-100 text-gray-700 px-2 py-1 rounded-md">{card.rate_items?.length || 0} lines</span>
                  {first?.rate && <span className="bg-primary-50 text-primary-700 px-2 py-1 rounded-md font-semibold">From {first.rate}</span>}
                  {first?.timeline && <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded-md">{first.timeline}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default RatesPage;
