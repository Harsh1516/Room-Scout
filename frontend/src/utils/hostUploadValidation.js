import { toast } from '../context/ToastContext';

export const validateHostStep = (stepNumber, formData, setFieldErrors = () => {}, shouldSetErrors = true) => {
  if (stepNumber === 1) {
    const cleanHostPhone = (formData?.phone || '').trim().replace(/\D/g, '');
    const raw10Phone =
      cleanHostPhone.length === 12 && cleanHostPhone.startsWith('91') ? cleanHostPhone.slice(2) : cleanHostPhone;

    if (!formData?.name || formData.name.trim().length < 2) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, name: 'Host name is required (min 2 characters).' }));
        toast.error('Host name min 2 chars');
      }
      return false;
    }

    if (!raw10Phone || raw10Phone.length < 10) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, phone: 'Host contact number must be at least 10 digits.' }));
        toast.error('Contact min 10 digits');
      }
      return false;
    }

    if (formData?.hasManager) {
      const mgrName = (formData?.managerName || '').trim();
      const rawMgrPhone = (formData?.managerPhone || '').trim().replace(/\D/g, '');
      const mgrPhone10 = rawMgrPhone.length === 12 && rawMgrPhone.startsWith('91') ? rawMgrPhone.slice(2) : rawMgrPhone;
      const mgrEmail = (formData?.managerEmail || '').trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (mgrName.length < 2) {
        if (shouldSetErrors) {
          setFieldErrors((prev) => ({ ...prev, managerName: 'Manager name is required (min 2 characters).' }));
          toast.error('Manager name min 2 chars');
        }
        return false;
      }
      if (mgrPhone10.length !== 10) {
        if (shouldSetErrors) {
          setFieldErrors((prev) => ({ ...prev, managerPhone: 'Manager mobile number must be 10 digits.' }));
          toast.error('Manager phone must be 10 digits');
        }
        return false;
      }
      if (!emailRegex.test(mgrEmail)) {
        if (shouldSetErrors) {
          setFieldErrors((prev) => ({ ...prev, managerEmail: 'Valid manager email address is required.' }));
          toast.error('Valid manager email required');
        }
        return false;
      }
    }

    if (!formData?.propertyName || formData.propertyName.trim().length < 3) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, propertyName: 'Property name must be at least 3 characters long.' }));
        toast.error('Property name min 3 chars');
      }
      return false;
    }
    if (!formData?.propertyType) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, propertyType: 'Please select a property category (e.g. PG, Hotel, HomeStay, Flat, Independent Room).' }));
        toast.error('Select property category');
      }
      return false;
    }
    if (!formData?.genderType) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, genderType: 'Please select who this stay is available for.' }));
        toast.error('Select target occupants');
      }
      return false;
    }
    return true;
  }

  if (stepNumber === 2) {
    const errors = {};
    if (!formData?.roadArea || formData.roadArea.trim().length < 2) errors.roadArea = 'Street / Road name is required.';
    if (!formData?.city || formData.city.trim().length < 2) errors.city = 'City is required.';
    if (!formData?.state || formData.state.trim().length < 2) errors.state = 'State is required.';
    if (!formData?.pincode || formData.pincode.trim().length < 4) errors.pincode = 'Valid PIN code is required.';

    if (Object.keys(errors).length > 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, ...errors }));
        const firstMsg = Object.values(errors)[0] || 'Please complete all address details.';
        toast.error(firstMsg.length > 25 ? 'Complete address details' : firstMsg);
      }
      return false;
    }
    return true;
  }

  if (stepNumber === 3) {
    const facilities = formData?.facilities && formData.facilities.length > 0 ? formData.facilities : formData?.amenities;
    if (!facilities || facilities.length === 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, facilities: 'Please select at least 1 facility/amenity.' }));
        toast.error('Select at least 1 facility');
      }
      return false;
    }
    if (!formData?.rules || formData.rules.length === 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, rules: 'Please select at least 1 house rule.' }));
        toast.error('Select at least 1 rule');
      }
      return false;
    }
    return true;
  }

  if (stepNumber === 4) {
    if (!formData?.images || formData.images.length === 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, images: 'Please upload at least 1 showcase photo.' }));
        toast.error('Upload at least 1 photo');
      }
      return false;
    }
    return true;
  }

  if (stepNumber === 5) {
    if (!formData?.description || formData.description.trim().length < 10) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, description: 'Description must be at least 10 characters long.' }));
        toast.error('Description min 10 chars');
      }
      return false;
    }
    const allRates = formData?.roomRates || [];
    const draftRateIds = new Set();
    const draftRateIndices = new Set();
    allRates.forEach((r, idx) => {
      if (r?._isDraft) {
        draftRateIndices.add(idx);
        if (r._id) draftRateIds.add(String(r._id));
      }
    });
    const validRates = allRates.filter((r) => r && !r._isDraft && (r.type || '').trim());
    if (validRates.length === 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, roomRates: 'Please configure at least 1 room category.' }));
        toast.error('Set at least 1 room rate');
      }
      return false;
    }
    const validRooms = (formData?.rooms || []).filter((rm) => {
      if (!rm || !(rm.roomNumber || '').trim()) return false;
      if (rm.rateId && draftRateIds.has(String(rm.rateId))) return false;
      if (typeof rm.categoryIndex === 'number' && draftRateIndices.has(rm.categoryIndex)) return false;
      return true;
    });
    if (validRooms.length === 0) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, rooms: 'Please add at least 1 room card.' }));
        toast.error('Add at least 1 room card');
      }
      return false;
    }
    return true;
  }

  if (stepNumber === 6) {
    const cleanUpi = (formData?.upiId || '').trim();
    const cleanPayee = (formData?.payeeName || '').trim();
    const isValidVpa = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(cleanUpi);

    if (!cleanUpi) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, upiId: 'Host UPI ID (VPA) is required.' }));
        toast.error('Enter UPI ID (e.g. mobile@upi)');
      }
      return false;
    }

    if (!isValidVpa) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, upiId: 'Invalid UPI ID format. Expected: username@bank.' }));
        toast.error('Invalid UPI ID format');
      }
      return false;
    }

    if (!cleanPayee || cleanPayee.length < 2) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, payeeName: 'Payee display name must be at least 2 characters.' }));
        toast.error('Payee name min 2 chars');
      }
      return false;
    }

    if (cleanPayee.length > 20) {
      if (shouldSetErrors) {
        setFieldErrors((prev) => ({ ...prev, payeeName: 'Payee display name cannot exceed 20 characters.' }));
        toast.error('Payee name max 20 chars');
      }
      return false;
    }

    return true;
  }

  return true;
};

export const canAccessHostStep = (targetStepId, formData) => {
  if (targetStepId <= 1) return true;
  for (let s = 1; s < targetStepId; s++) {
    if (!validateHostStep(s, formData, () => {}, false)) {
      return false;
    }
  }
  return true;
};
