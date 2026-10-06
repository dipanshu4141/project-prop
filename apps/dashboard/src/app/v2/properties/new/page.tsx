'use client';

// apps/dashboard/src/app/v2/properties/new/page.tsx

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { apiPost } from '@/lib/api';

type ListingType = 'RENT' | 'SALE';
type Category    = 'RESIDENTIAL' | 'COMMERCIAL' | 'PLOT';
type Furnishing  = 'FULLY_FURNISHED' | 'SEMI_FURNISHED' | 'UNFURNISHED';
type SourceType  = 'REALTOR' | 'OWNER';

const BHK_OPTIONS = ['1RK', '1', '1.5', '2', '2.5', '3', '3.5', '4', '5+'];
const FURNISH_LABELS: Record<Furnishing, string> = {
  FULLY_FURNISHED: 'Fully furnished',
  SEMI_FURNISHED:  'Semi furnished',
  UNFURNISHED:     'Unfurnished',
};

const INPUT =
  'h-11 w-full rounded-xl bg-slate-50 px-3 text-[14px] text-[#0B1F14] placeholder:text-slate-400 ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400';

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-[13px] font-medium text-slate-600">
      {children}
      {required && <span className="ml-0.5 text-red-500">*</span>}
    </label>
  );
}

function Chips<T extends string>({ options, value, onChange, labels }: {
  options: T[];
  value: T | '';
  onChange: (v: T) => void;
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={[
            'h-10 rounded-full px-4 text-[14px] font-medium transition-all',
            value === o ? 'bg-[#0B1F14] text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:ring-slate-300',
          ].join(' ')}
        >
          {labels?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <h2 className="text-[15px] font-semibold text-[#0B1F14]">{title}</h2>
      {children}
    </section>
  );
}

export default function NewPropertyPage() {
  const router = useRouter();

  const [listingType, setListingType] = useState<ListingType | ''>('');
  const [category, setCategory] = useState<Category | ''>('');
  const [bhk, setBhk] = useState('');

  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [building, setBuilding] = useState('');
  const [location, setLocation] = useState('');

  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [negotiable, setNegotiable] = useState(false);

  const [areaSqft, setAreaSqft] = useState('');
  const [furnishing, setFurnishing] = useState<Furnishing | ''>('');
  const [floor, setFloor] = useState('');
  const [totalFloors, setTotalFloors] = useState('');

  const [sourceType, setSourceType] = useState<SourceType>('REALTOR');
  const [contactName, setContactName] = useState('');
  const [firmName, setFirmName] = useState('');
  const [contactNumber, setContactNumber] = useState('');

  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isRent = listingType === 'RENT';
  const isResidential = category === 'RESIDENTIAL';

  const handleSubmit = async () => {
    setError('');
    if (!listingType) { setError('Choose Rent or Sale.'); return; }
    if (contactNumber.replace(/\D/g, '').length < 10) { setError('Enter a valid 10-digit contact number.'); return; }

    setSaving(true);
    try {
      // Human-readable keys — this becomes the text block the AI parses.
      const propertyData: Record<string, string | undefined> = {
        'Listing type':   listingType === 'RENT' ? 'For rent' : 'For sale',
        'Category':       category ? (category === 'PLOT' ? 'Plot / land' : category.toLowerCase()) : undefined,
        'BHK':            bhk ? (bhk === '1RK' ? '1RK' : `${bhk} BHK`) : undefined,
        'Building':       building.trim() || undefined,
        'Area':           area.trim() || undefined,
        'City':           city.trim() || undefined,
        'Landmark':       location.trim() || undefined,
        [isRent ? 'Monthly rent' : 'Asking price']: price ? `₹${price}` : undefined,
        'Deposit':        isRent && deposit ? `₹${deposit}` : undefined,
        'Negotiable':     negotiable ? 'Yes' : undefined,
        'Carpet area':    areaSqft ? `${areaSqft} sqft` : undefined,
        'Furnishing':     furnishing ? FURNISH_LABELS[furnishing] : undefined,
        'Floor':          floor ? `${floor}${totalFloors ? ` of ${totalFloors}` : ''}` : undefined,
        'Notes':          notes.trim() || undefined,
      };

      await apiPost('/properties/manual', {
        method: 'FORM',
        propertyData,
        source: {
          type: sourceType === 'OWNER' ? 'Owner' : 'Realtor',
          contactNumber: contactNumber.trim(),
          name: contactName.trim() || undefined,
          firmName: firmName.trim() || undefined,
        },
      });

      router.push('/v2/properties');
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? "Couldn't add the listing. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <div className="mx-auto max-w-2xl space-y-3 px-4 pt-5 pb-8 lg:pt-8">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/v2/properties')}
            aria-label="Back"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#0B1F14] ring-1 ring-inset ring-slate-200"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wide text-emerald-700">Inventory</p>
            <h1 className="text-[22px] font-bold leading-tight text-[#0B1F14]">Add property</h1>
          </div>
        </div>

        {error && <div className="rounded-2xl bg-red-50 px-4 py-3 text-[14px] text-red-700">{error}</div>}

        <Card title="What is it?">
          <div>
            <Label required>Rent or sale</Label>
            <Chips options={['RENT', 'SALE'] as ListingType[]} value={listingType} onChange={setListingType} labels={{ RENT: 'For rent', SALE: 'For sale' }} />
          </div>
          <div>
            <Label>Category</Label>
            <Chips
              options={['RESIDENTIAL', 'COMMERCIAL', 'PLOT'] as Category[]}
              value={category}
              onChange={setCategory}
              labels={{ RESIDENTIAL: 'Residential', COMMERCIAL: 'Commercial', PLOT: 'Plot / land' }}
            />
          </div>
          {isResidential && (
            <div>
              <Label>BHK</Label>
              <Chips options={BHK_OPTIONS} value={bhk} onChange={setBhk} />
            </div>
          )}
        </Card>

        <Card title="Location">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><Label>Area / locality</Label><input className={INPUT} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Andheri West" /></div>
            <div><Label>City</Label><input className={INPUT} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" /></div>
          </div>
          <div><Label>Building / society</Label><input className={INPUT} value={building} onChange={(e) => setBuilding(e.target.value)} placeholder="Oberoi Springs" /></div>
          <div><Label>Landmark</Label><input className={INPUT} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Near DN Nagar Metro" /></div>
        </Card>

        <Card title="Price">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{isRent ? 'Monthly rent (₹)' : 'Asking price (₹)'}</Label>
              <input type="number" inputMode="numeric" min={0} className={INPUT} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={isRent ? '45000' : '8500000'} />
            </div>
            {isRent && (
              <div>
                <Label>Deposit (₹)</Label>
                <input type="number" inputMode="numeric" min={0} className={INPUT} value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="90000" />
              </div>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-2.5">
            <input type="checkbox" checked={negotiable} onChange={(e) => setNegotiable(e.target.checked)} className="h-5 w-5 rounded accent-emerald-600" />
            <span className="text-[14px] text-slate-700">Price is negotiable</span>
          </label>
        </Card>

        <Card title="Details">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Carpet area (sqft)</Label><input type="number" inputMode="numeric" min={0} className={INPUT} value={areaSqft} onChange={(e) => setAreaSqft(e.target.value)} placeholder="950" /></div>
            <div>
              <Label>Furnishing</Label>
              <select className={INPUT} value={furnishing} onChange={(e) => setFurnishing(e.target.value as Furnishing)}>
                <option value="">Select…</option>
                {(Object.keys(FURNISH_LABELS) as Furnishing[]).map((f) => <option key={f} value={f}>{FURNISH_LABELS[f]}</option>)}
              </select>
            </div>
            <div><Label>Floor</Label><input type="number" inputMode="numeric" className={INPUT} value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="4" /></div>
            <div><Label>Total floors</Label><input type="number" inputMode="numeric" className={INPUT} value={totalFloors} onChange={(e) => setTotalFloors(e.target.value)} placeholder="12" /></div>
          </div>
        </Card>

        <Card title="Contact">
          <Chips options={['REALTOR', 'OWNER'] as SourceType[]} value={sourceType} onChange={setSourceType} labels={{ REALTOR: 'Realtor', OWNER: 'Owner' }} />
          <div>
            <Label required>Phone number</Label>
            <input type="tel" inputMode="tel" className={INPUT} value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} placeholder="98200 01234" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><Label>Name</Label><input className={INPUT} value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Ravi Sharma" /></div>
            {sourceType === 'REALTOR' && (
              <div><Label>Firm</Label><input className={INPUT} value={firmName} onChange={(e) => setFirmName(e.target.value)} placeholder="Sharma Realty" /></div>
            )}
          </div>
        </Card>

        <Card title="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Facing, parking, amenities…"
            className="w-full resize-none rounded-xl bg-slate-50 px-3 py-2.5 text-[14px] text-[#0B1F14] placeholder:text-slate-400 ring-1 ring-inset ring-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
        </Card>

        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 bg-[#F7F5F0]/95 px-4 pt-2 pb-3 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F14] text-[15px] font-semibold text-white disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Adding listing…' : 'Add listing'}
          </button>
        </div>
      </div>
    </div>
  );
}