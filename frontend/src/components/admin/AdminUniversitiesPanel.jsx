import { useState, useEffect, useCallback } from 'react';
import { adminAPI, staysAPI } from '../../services/api';
import { toast } from '../../context/ToastContext';

export function AdminUniversitiesPanel() {
  const [universities, setUniversities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUniversities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await staysAPI.getUniversities();
      if (Array.isArray(res?.universities)) {
        setUniversities(res.universities);
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to load universities');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUniversities();
  }, [loadUniversities]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanCity = city.trim();
    if (!cleanName || !cleanCity) {
      toast.error('Please enter both university name and city.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await adminAPI.createUniversity({ name: cleanName, city: cleanCity });
      if (res?.university) {
        setUniversities((prev) => [...prev, res.university]);
        setName('');
        setCity('');
        toast.success('University added to nearby list');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to add university');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await adminAPI.deleteUniversity(id);
      setUniversities((prev) => prev.filter((u) => u._id !== id));
      toast.success('University removed');
    } catch (err) {
      toast.error(err?.message || 'Failed to remove university');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#1f1b16]">Nearby Universities & Campuses</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Universities added here appear dynamically when users click the &quot;Near&quot; button in the search bar.
          </p>
        </div>

        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="University / Campus name (e.g. Graphic Era Hill University Bhimtal Campus)"
            className="sm:col-span-7 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm text-[#1f1b16] focus:outline-none focus:border-[#0078d4] focus:bg-white"
          />
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City (e.g. Bhimtal)"
            className="sm:col-span-3 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm text-[#1f1b16] focus:outline-none focus:border-[#0078d4] focus:bg-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="sm:col-span-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-all cursor-pointer active:scale-95"
          >
            {submitting ? 'Adding...' : 'Add'}
          </button>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200/80 flex items-center justify-between">
          <span className="text-sm font-bold text-[#1f1b16]">
            Added Universities ({universities.length})
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-center text-sm text-stone-500">Loading universities...</div>
        ) : universities.length === 0 ? (
          <div className="p-6 text-center text-sm text-stone-500">No universities added yet.</div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {universities.map((uni) => (
              <li key={uni._id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1f1b16] truncate">{uni.name}</p>
                  <p className="text-xs text-stone-500">City: {uni.city}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(uni._id)}
                  className="px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
