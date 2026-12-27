import { useState, useEffect, useCallback } from 'react';
import { toast } from '../../context/ToastContext';
import { adminAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { DotGridWaveLoader } from '../common/DotGridWaveLoader';
import { InstantDialog } from '../common/InstantDialog';

const BILL_FILTER_TABS = [
  { key: 'PAYMENT_PENDING', label: 'Pending' },
  { key: 'PAID', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
];

const readFileAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

export function AdminSubscriptionsView({ onRefresh = () => {} }) {
  const [nightlyBills, setNightlyBills] = useState([]);
  const [billCounts, setBillCounts] = useState({ PAYMENT_PENDING: 0, PAID: 0, REJECTED: 0 });
  const [loadingNightlyBills, setLoadingNightlyBills] = useState(true);
  const [verifyingBillId, setVerifyingBillId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('PAYMENT_PENDING');
  const [pendingMode, setPendingMode] = useState('manual');
  const [confirmAction, setConfirmAction] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statementFile, setStatementFile] = useState(null);
  const [pdfPassword, setPdfPassword] = useState('');
  const [needsPdfPassword, setNeedsPdfPassword] = useState(false);
  const [extractingUtrs, setExtractingUtrs] = useState(false);
  const [extractedUtrs, setExtractedUtrs] = useState([]);
  const [extractedEntries, setExtractedEntries] = useState([]);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [hasMatched, setHasMatched] = useState(false);
  const [bulkApproving, setBulkApproving] = useState(false);

  const fetchNightlyBills = useCallback(async (targetStatus = statusFilter) => {
    try {
      setLoadingNightlyBills(true);
      const res = await adminAPI.getAdminNightlyBills({ status: targetStatus });
      if (res?.success && Array.isArray(res.bills)) {
        setNightlyBills(res.bills.filter((b) => b.status === targetStatus));
        if (res.counts) {
          setBillCounts({
            PAYMENT_PENDING: Number(res.counts.PAYMENT_PENDING || 0),
            PAID: Number(res.counts.PAID || 0),
            REJECTED: Number(res.counts.REJECTED || 0),
          });
        }
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load nightly bills.');
    } finally {
      setLoadingNightlyBills(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) fetchNightlyBills(statusFilter);
    });

    const socket = getSocket();
    const handleBillUpdate = () => {
      if (!cancelled) fetchNightlyBills(statusFilter);
    };
    socket.on('admin:nightly_bill_submitted', handleBillUpdate);
    socket.on('billing:updated', handleBillUpdate);

    return () => {
      cancelled = true;
      socket.off('admin:nightly_bill_submitted', handleBillUpdate);
      socket.off('billing:updated', handleBillUpdate);
    };
  }, [fetchNightlyBills, statusFilter]);

  const handleExtractStatement = async () => {
    if (!statementFile) {
      toast.error('Please attach a bank statement file first.');
      return;
    }
    try {
      setExtractingUtrs(true);
      const isPdf =
        statementFile.type === 'application/pdf' || /\.pdf$/i.test(statementFile.name || '');
      const payload = isPdf
        ? {
            fileName: statementFile.name,
            fileBase64: await readFileAsBase64(statementFile),
            ...(pdfPassword ? { password: pdfPassword } : {}),
          }
        : { fileName: statementFile.name, fileText: await statementFile.text() };

      const res = await adminAPI.extractStatementUtrs(payload);
      const utrs = Array.isArray(res?.utrs) ? res.utrs : [];
      const entries =
        Array.isArray(res?.entries) && res.entries.length > 0
          ? res.entries
          : utrs.map((u) => ({ utr: u, amount: null }));
      setExtractedUtrs(utrs);
      setExtractedEntries(entries);
      setHasExtracted(true);
      setHasMatched(false);
      setNeedsPdfPassword(false);
      if (utrs.length === 0) {
        toast.info('No 12-digit UTR numbers found in this file.');
      } else {
        toast.success(`Extracted ${utrs.length} unique 12-digit UTR${utrs.length === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      if (err?.code === 'PDF_PASSWORD_REQUIRED' || /password/i.test(err?.message || '')) {
        setNeedsPdfPassword(true);
      }
      toast.error(err.message || 'Could not extract UTRs from the attached bank statement.');
    } finally {
      setExtractingUtrs(false);
    }
  };

  const hostBillByUtr = new Map();
  if (statusFilter === 'PAYMENT_PENDING') {
    for (const bill of nightlyBills) {
      const digits = String(bill?.utrNumber || '').replace(/[^0-9]/g, '');
      if (digits.length === 12 && !hostBillByUtr.has(digits)) {
        hostBillByUtr.set(digits, bill);
      }
    }
  }

  const comparisonRows = extractedEntries.map((entry) => {
    const bankUtr = String(entry?.utr || '').replace(/[^0-9]/g, '');
    const bankAmount =
      entry?.amount !== null && entry?.amount !== undefined && Number.isFinite(Number(entry.amount))
        ? Number(entry.amount)
        : null;
    const hostBill = hostBillByUtr.get(bankUtr) || null;
    const hostAmount = hostBill
      ? Number(hostBill.amount ?? hostBill.pendingAmount ?? hostBill.totalAmountDue ?? 0)
      : null;
    const isRowMatched = Boolean(
      hostBill &&
        bankUtr &&
        bankAmount !== null &&
        hostAmount !== null &&
        Math.abs(bankAmount - hostAmount) < 0.01
    );
    return {
      bankUtr,
      bankAmount,
      hostBill,
      hostAmount,
      isRowMatched,
    };
  });

  const sortedComparisonRows = hasMatched
    ? [...comparisonRows].sort((a, b) => Number(b.isRowMatched) - Number(a.isRowMatched))
    : comparisonRows;

  const matchedUtrSet = new Set(
    comparisonRows.filter((r) => r.isRowMatched).map((r) => r.bankUtr)
  );

  const isBillMatched = (bill) => {
    if (!hasMatched || matchedUtrSet.size === 0) return false;
    const digits = String(bill?.utrNumber || '').replace(/[^0-9]/g, '');
    return digits.length === 12 && matchedUtrSet.has(digits);
  };

  const displayedBills =
    statusFilter === 'PAYMENT_PENDING' && hasMatched
      ? [...nightlyBills].sort((a, b) => Number(isBillMatched(b)) - Number(isBillMatched(a)))
      : nightlyBills;

  const matchedPendingBills =
    statusFilter === 'PAYMENT_PENDING' ? displayedBills.filter(isBillMatched) : [];

  const handleMatchRecords = () => {
    if (!hasExtracted) {
      toast.error('Extract UTRs from your bank statement first.');
      return;
    }
    setHasMatched(true);
    const matchedCount = comparisonRows.filter((r) => r.isRowMatched).length;
    if (matchedCount === 0) {
      toast.info('No pending host UTR & payment amount matched the bank statement.');
    } else {
      toast.success(`Matched ${matchedCount} payment${matchedCount === 1 ? '' : 's'}!`);
    }
  };

  const handleConfirmVerify = async () => {
    if (confirmAction?.action === 'approve_all') {
      const targets = confirmAction.bills || [];
      if (targets.length === 0) return;
      try {
        setBulkApproving(true);
        let successCount = 0;
        for (const bill of targets) {
          const res = await adminAPI.verifyAdminNightlyBill(bill._id, { action: 'approve', reason: '' });
          if (res?.success) successCount += 1;
        }
        toast.success(`Approved ${successCount} matched payment${successCount === 1 ? '' : 's'}!`);
        setConfirmAction(null);
        setHasMatched(false);
        await fetchNightlyBills(statusFilter);
        onRefresh();
      } catch (err) {
        toast.error(err.message || 'Failed while approving matched payments.');
      } finally {
        setBulkApproving(false);
      }
      return;
    }

    if (!confirmAction?.bill?._id) return;
    const { bill, action } = confirmAction;
    try {
      setVerifyingBillId(bill._id);
      const res = await adminAPI.verifyAdminNightlyBill(bill._id, {
        action,
        reason: action === 'reject' ? (rejectReason.trim() || 'UTR did not match bank statement.') : '',
      });
      if (res?.success) {
        toast.success(res.message || (action === 'approve' ? 'Monthly bill verified!' : 'Monthly bill rejected.'));
        setConfirmAction(null);
        setRejectReason('');
        await fetchNightlyBills(statusFilter);
        onRefresh();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update monthly bill.');
    } finally {
      setVerifyingBillId(null);
    }
  };

  if (loadingNightlyBills && nightlyBills.length === 0) {
    return <DotGridWaveLoader fullScreen={false} className="py-20" />;
  }

  return (
    <div className="w-full flex flex-col divide-y divide-stone-200/80 bg-white">
      <div className="px-4 sm:px-6 lg:px-8 py-4">
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {BILL_FILTER_TABS.map((tab) => {
            const isSelected = statusFilter === tab.key;
            const count = Number(billCounts[tab.key] || 0);
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[54px] sm:min-h-[58px] px-3 py-3 rounded-2xl text-sm sm:text-base font-bold transition-all cursor-pointer active:scale-[0.98] border flex items-center justify-center gap-2 ${
                  isSelected
                    ? 'bg-[#1f1b16] text-white border-[#1f1b16] shadow-sm'
                    : 'bg-[#faf8f4] text-stone-700 border-stone-200/90 hover:bg-stone-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-bold tabular-nums inline-flex items-center justify-center leading-none ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-stone-200/80 text-stone-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {statusFilter === 'PAYMENT_PENDING' && (
        <div className="px-4 sm:px-6 lg:px-8 py-3 bg-[#faf8f4] border-b border-stone-200/80">
          <div className="grid grid-cols-2 gap-2.5 max-w-sm">
            <button
              type="button"
              onClick={() => setPendingMode('pdf')}
              className={`min-h-[44px] px-4 rounded-full text-sm font-bold border transition-all cursor-pointer ${
                pendingMode === 'pdf'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              PDF
            </button>
            <button
              type="button"
              onClick={() => setPendingMode('manual')}
              className={`min-h-[44px] px-4 rounded-full text-sm font-bold border transition-all cursor-pointer ${
                pendingMode === 'manual'
                  ? 'bg-[#1f1b16] text-white border-[#1f1b16] shadow-xs'
                  : 'bg-white text-slate-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              Manual
            </button>
          </div>
        </div>
      )}

      {statusFilter === 'PAYMENT_PENDING' && pendingMode === 'pdf' && (
        <div className="px-4 sm:px-6 lg:px-8 py-4 bg-[#faf8f4] space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <label className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl border border-dashed border-stone-300 bg-white hover:border-stone-400 flex items-center justify-between gap-3 cursor-pointer transition-colors">
              <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">
                {statementFile ? statementFile.name : 'Attach bank statement (CSV, TXT, PDF)'}
              </span>
              <span className="px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-xs font-semibold shrink-0">
                Choose File
              </span>
              <input
                type="file"
                accept=".csv,.txt,.pdf,.tsv,.html,.xls,.xlsx"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setStatementFile(file);
                  setPdfPassword('');
                  setNeedsPdfPassword(false);
                  setExtractedUtrs([]);
                  setExtractedEntries([]);
                  setHasExtracted(false);
                  setHasMatched(false);
                }}
              />
            </label>

            {needsPdfPassword && (
              <input
                type="password"
                value={pdfPassword}
                onChange={(e) => setPdfPassword(e.target.value)}
                placeholder="PDF Password"
                className="w-full sm:w-44 min-h-[46px] px-4 rounded-full border border-amber-300 bg-white text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
            )}

            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:shrink-0">
              <button
                type="button"
                disabled={!statementFile || extractingUtrs}
                onClick={handleExtractStatement}
                className="min-h-[46px] px-3 sm:px-5 rounded-full bg-[#1f1b16] hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                {extractingUtrs ? 'Extracting…' : 'Extract'}
              </button>

              <button
                type="button"
                disabled={!hasExtracted || nightlyBills.length === 0}
                onClick={handleMatchRecords}
                className="min-h-[46px] px-3 sm:px-5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                Match
              </button>

              <button
                type="button"
                disabled={matchedPendingBills.length === 0 || bulkApproving}
                onClick={() =>
                  setConfirmAction({
                    action: 'approve_all',
                    bills: matchedPendingBills,
                  })
                }
                className="min-h-[46px] px-3 sm:px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-45 transition-colors shadow-xs whitespace-nowrap"
              >
                Accept all{matchedPendingBills.length > 0 ? ` (${matchedPendingBills.length})` : ''}
              </button>
            </div>
          </div>

          {hasExtracted && (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-600">
                {extractedUtrs.length} unique 12-digit UTR{extractedUtrs.length === 1 ? '' : 's'} extracted
                {hasMatched ? ` • ${matchedPendingBills.length} matched on top` : ''}
              </p>

              {sortedComparisonRows.length > 0 && (
                <div className="rounded-2xl border border-stone-200/90 bg-white overflow-hidden">
                  <div className="min-h-[380px] max-h-[calc(100dvh-280px)] overflow-y-auto overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-[13px]">
                      <thead className="sticky top-0 bg-stone-100 text-stone-600 uppercase text-[10px] sm:text-[11px] font-bold tracking-wider border-b border-stone-200">
                        <tr>
                          <th className="py-2.5 px-3">Bank UTR</th>
                          <th className="py-2.5 px-3">Host UTR</th>
                          <th className="py-2.5 px-3 text-center">Match</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {sortedComparisonRows.map((row) => (
                          <tr
                            key={row.bankUtr}
                            className={row.isRowMatched && hasMatched ? 'bg-emerald-50/70' : 'hover:bg-stone-50/70'}
                          >
                            <td className="py-2.5 px-3 font-mono text-slate-900">
                              <div className="font-semibold">{row.bankUtr}</div>
                              <div className="text-[11px] text-slate-500 font-sans">
                                {row.bankAmount !== null
                                  ? `₹${row.bankAmount.toLocaleString('en-IN')}`
                                  : 'Amount N/A'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-900">
                              {row.hostBill ? (
                                <>
                                  <div className="font-semibold">{row.hostBill.utrNumber}</div>
                                  <div className="text-[11px] text-slate-500 font-sans">
                                    ₹{Number(row.hostAmount || 0).toLocaleString('en-IN')}
                                    {row.hostBill.propertyTitle ? ` • ${row.hostBill.propertyTitle}` : ''}
                                  </div>
                                </>
                              ) : (
                                <span className="text-slate-400 font-sans">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {row.isRowMatched && row.hostBill ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={verifyingBillId === row.hostBill._id}
                                    onClick={() => {
                                      setRejectReason('');
                                      setConfirmAction({ bill: row.hostBill, action: 'approve' });
                                    }}
                                    className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    disabled={verifyingBillId === row.hostBill._id}
                                    onClick={() => {
                                      setRejectReason('');
                                      setConfirmAction({ bill: row.hostBill, action: 'reject' });
                                    }}
                                    className="px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                  >
                                    Reject
                                  </button>
                                </div>
                              ) : row.hostBill ? (
                                <button
                                  type="button"
                                  disabled={verifyingBillId === row.hostBill._id}
                                  onClick={() => {
                                    setRejectReason('Payment amount did not match bank statement.');
                                    setConfirmAction({ bill: row.hostBill, action: 'reject' });
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                >
                                  Reject
                                </button>
                              ) : (
                                <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-600">
                                  No
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!(statusFilter === 'PAYMENT_PENDING' && pendingMode === 'pdf') && (
        displayedBills.length === 0 ? (
          <div className="px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-slate-500">
            No {BILL_FILTER_TABS.find((t) => t.key === statusFilter)?.label.toLowerCase()} bills found.
          </div>
        ) : (
          <div className="px-4 sm:px-6 lg:px-8 py-5 grid grid-cols-1 xl:grid-cols-2 gap-4 bg-slate-50/60">
          {displayedBills.map((bill) => {
            const matched = isBillMatched(bill);
            const displayAmount = Number(bill.amount ?? bill.pendingAmount ?? bill.amountPaid ?? bill.totalAmountDue ?? 0);
            const displayNights = Number(bill.nightsCount ?? bill.pendingNights ?? bill.totalBookedNights ?? 0);
            return (
              <div
                key={bill._id}
                className={`relative overflow-hidden w-full flex flex-col justify-between p-4 sm:p-5 rounded-2xl bg-white border transition-all duration-200 gap-3.5 ${
                  matched
                    ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-[0_4px_20px_rgba(16,185,129,0.12)]'
                    : 'border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_20px_rgba(0,0,0,0.07)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-slate-900 truncate">
                      {bill.propertyTitle || bill.hostName || 'Hotel / HomeStay'}
                    </p>
                    <p className="text-xs sm:text-[13px] text-slate-500 truncate mt-0.5">
                      {bill.propertyType} • {bill.monthKey} • {bill.hostEmail}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {matched && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-600 text-white">
                        MATCHED
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        bill.status === 'PAID'
                          ? 'bg-emerald-100 text-emerald-700'
                          : bill.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {bill.status === 'PAID' ? 'APPROVED' : bill.status === 'REJECTED' ? 'REJECTED' : 'PENDING'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[13px] sm:text-sm border-t border-slate-200/70 pt-3">
                  <span className="text-slate-600 font-medium">
                    {bill.status === 'PAID'
                      ? 'Verified Payment'
                      : `${displayNights} ${displayNights === 1 ? 'night' : 'nights'} × ₹${bill.ratePerNight || 50}`}
                  </span>
                  <span className="text-lg font-extrabold text-slate-900">
                    ₹{displayAmount.toLocaleString('en-IN')}
                  </span>
                </div>

                {bill.utrNumber && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50/80 border border-amber-200/80 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-amber-900 truncate">
                      UTR: {bill.utrNumber}
                    </span>
                  </div>
                )}

                {bill.status === 'REJECTED' && bill.rejectionReason && (
                  <p className="text-xs font-medium text-rose-600">
                    {bill.rejectionReason}
                  </p>
                )}

                {bill.status === 'PAYMENT_PENDING' && (
                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={verifyingBillId === bill._id}
                      onClick={() => {
                        setRejectReason('');
                        setConfirmAction({ bill, action: 'approve' });
                      }}
                      className="flex-1 min-h-[44px] px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Verify &amp; Mark Paid
                    </button>
                    <button
                      type="button"
                      disabled={verifyingBillId === bill._id}
                      onClick={() => {
                        setRejectReason('');
                        setConfirmAction({ bill, action: 'reject' });
                      }}
                      className="min-h-[44px] px-5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          </div>
        )
      )}

      {confirmAction && (
        <InstantDialog
          label={
            confirmAction.action === 'approve_all'
              ? 'Confirm Bulk Bill Approval'
              : confirmAction.action === 'approve'
              ? 'Confirm Bill Approval'
              : 'Confirm Bill Rejection'
          }
          busy={Boolean(verifyingBillId || bulkApproving)}
          onDismiss={() => {
            if (!verifyingBillId && !bulkApproving) {
              setConfirmAction(null);
              setRejectReason('');
            }
          }}
          className="w-[calc(100%-2rem)] max-w-sm"
          backdrop="backdrop:bg-black/60 backdrop:backdrop-blur-xs"
        >
          <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                {confirmAction.action === 'approve_all'
                  ? `Accept All ${confirmAction.bills?.length || 0} Matched Payments?`
                  : confirmAction.action === 'approve'
                  ? 'Accept Bill Payment?'
                  : 'Reject Bill Payment?'}
              </h3>
              {confirmAction.action === 'approve_all' ? (
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  All {confirmAction.bills?.length || 0} UTR-matched stays will be approved and activated immediately (Total: ₹
                  {(confirmAction.bills || [])
                    .reduce((sum, b) => sum + Number(b.amount ?? b.pendingAmount ?? b.totalAmountDue ?? 0), 0)
                    .toLocaleString('en-IN')}
                  ).
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  <strong className="text-slate-900">
                    {confirmAction.bill.propertyTitle || confirmAction.bill.hostName || 'Hotel / HomeStay'}
                  </strong>{' '}
                  • ₹{Number(confirmAction.bill.amount ?? confirmAction.bill.pendingAmount ?? confirmAction.bill.totalAmountDue ?? 0).toLocaleString('en-IN')}
                  {confirmAction.bill.utrNumber ? ` • UTR: ${confirmAction.bill.utrNumber}` : ''}
                </p>
              )}
            </div>

            {confirmAction.action === 'reject' && (
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason (optional)"
                className="w-full min-h-[44px] px-4 rounded-full border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
              />
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(verifyingBillId || bulkApproving)}
                onClick={() => {
                  setConfirmAction(null);
                  setRejectReason('');
                }}
                className="flex-1 min-h-[44px] px-4 rounded-full border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(verifyingBillId || bulkApproving)}
                onClick={handleConfirmVerify}
                className={`flex-1 min-h-[44px] px-4 rounded-full text-white text-sm font-semibold cursor-pointer disabled:opacity-60 ${
                  confirmAction.action === 'reject'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {verifyingBillId || bulkApproving
                  ? 'Processing…'
                  : confirmAction.action === 'approve_all'
                  ? 'Confirm Accept All'
                  : confirmAction.action === 'approve'
                  ? 'Confirm Accept'
                  : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </InstantDialog>
      )}
    </div>
  );
}

export default AdminSubscriptionsView;
