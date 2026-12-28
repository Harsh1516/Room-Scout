import { toast } from '../context/ToastContext';

export const getHostStepError = (stepNumber, formData) => {
  if (stepNumber === 1) {
    const cleanHostPhone = (formData?.phone || '').trim().replace(/\D/g, '');
    const raw10Phone =
      cleanHostPhone.length === 12 && cleanHostPhone.startsWith('91') ? cleanHostPhone.slice(2) : cleanHostPhone;

    if (!formData?.name || formData.name.trim().length < 2) {
      return { field: 'name', message: 'Host name is required (min 2 characters).', summary: 'Host name min 2 chars' };
    }

    if (!raw10Phone || raw10Phone.length < 10) {
      return { field: 'phone', message: 'Host contact number must be at least 10 digits.', summary: 'Contact min 10 digits' };
    }

    if (formData?.hasManager) {
      const mgrName = (formData?.managerName || '').trim();
      const rawMgrPhone = (formData?.managerPhone || '').trim().replace(/\D/g, '');
      const mgrPhone10 = rawMgrPhone.length === 12 && rawMgrPhone.startsWith('91') ? rawMgrPhone.slice(2) : rawMgrPhone;
      const mgrEmail = (formData?.managerEmail || '').trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (mgrName.length < 2) {
        return { field: 'managerName', message: 'Manager name is required (min 2 characters).', summary: 'Manager name min 2 chars' };
      }
      if (mgrPhone10.length !== 10) {
        return { field: 'managerPhone', message: 'Manager mobile number must be 10 digits.', summary: 'Manager phone must be 10 digits' };
      }
      if (!emailRegex.test(mgrEmail)) {
        return { field: 'managerEmail', message: 'Valid manager email address is required.', summary: 'Valid manager email required' };
      }
    }

    if (!formData?.propertyName || formData.propertyName.trim().length < 3) {
      return { field: 'propertyName', message: 'Property name must be at least 3 characters long.', summary: 'Property name min 3 chars' };
    }
    if (!formData?.propertyType) {
      return { field: 'propertyType', message: 'Please select a property category (e.g. PG, Hotel, HomeStay, Flat, Independent Room).', summary: 'Select property category' };
    }
    if (!formData?.genderType) {
      return { field: 'genderType', message: 'Please select who this stay is available for.', summary: 'Select target occupants' };
    }

    const normPropType = String(formData?.propertyType || '').trim().toLowerCase();
    const isMealPlanType = ['pg', 'independent room'].includes(normPropType);
    const isMenuOnlyType = ['hotel', 'homestay'].includes(normPropType);
    if ((isMealPlanType || isMenuOnlyType) && Boolean(formData?.foodIncluded)) {
      if (!String(formData?.foodMenuPhoto || '').trim()) {
        return {
          field: 'foodMenuPhoto',
          message: `Please upload a menu photo when ${isMenuOnlyType ? 'Food Available' : 'Food Included'} is set to Yes.`,
          summary: 'Upload food menu photo',
        };
      }
      if (isMealPlanType) {
        const validFoodPlans = (Array.isArray(formData?.foodPlans) ? formData.foodPlans : []).filter(
          (fp) => fp && String(fp.times || '').trim() && Number(String(fp.price || 0).replace(/[^0-9]/g, '')) > 0
        );
        if (validFoodPlans.length === 0) {
          return {
            field: 'foodPlans',
            message: 'Please enter at least one meal pricing detail (times and price).',
            summary: 'Enter meal pricing detail',
          };
        }
      }
    }
    return null;
  }

  if (stepNumber === 2) {
    const errors = {};
    if (!formData?.roadArea || formData.roadArea.trim().length < 2) errors.roadArea = 'Street / Road name is required.';
    if (!formData?.city || formData.city.trim().length < 2) errors.city = 'City is required.';
    if (!formData?.state || formData.state.trim().length < 2) errors.state = 'State is required.';
    if (!formData?.pincode || formData.pincode.trim().length < 4) errors.pincode = 'Valid PIN code is required.';

    const field = Object.keys(errors)[0];
    return field ? { field, message: errors[field] } : null;
  }

  if (stepNumber === 3) {
    const facilities = formData?.facilities && formData.facilities.length > 0 ? formData.facilities : formData?.amenities;
    if (!facilities || facilities.length === 0) {
      return { field: 'facilities', message: 'Please select at least 1 facility/amenity.', summary: 'Select at least 1 facility' };
    }
    if (!formData?.rules || formData.rules.length === 0) {
      return { field: 'rules', message: 'Please select at least 1 house rule.', summary: 'Select at least 1 rule' };
    }
    return null;
  }

  if (stepNumber === 4) {
    const imgs = Array.isArray(formData?.images) ? formData.images : [];
    const hasFront = Boolean(String(imgs[0] || '').trim());
    const hasSide = Boolean(String(imgs[1] || '').trim());
    if (!hasFront) {
      return { field: 'images', message: 'Front View photo (4:3) is compulsory.', summary: 'Upload Front View (4:3) photo' };
    }
    if (!hasSide) {
      return { field: 'images', message: 'Side View photo (3:4) is compulsory.', summary: 'Upload Side View (3:4) photo' };
    }
    return null;
  }

  if (stepNumber === 5) {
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
      return { field: 'roomRates', message: 'Please configure at least 1 room category.', summary: 'Set at least 1 room rate' };
    }
    const validRooms = (formData?.rooms || []).filter((rm) => {
      if (!rm || !(rm.roomNumber || '').trim()) return false;
      if (rm.rateId && draftRateIds.has(String(rm.rateId))) return false;
      if (typeof rm.categoryIndex === 'number' && draftRateIndices.has(rm.categoryIndex)) return false;
      return true;
    });
    if (validRooms.length === 0) {
      return { field: 'rooms', message: 'Please add at least 1 room card.', summary: 'Add at least 1 room card' };
    }
    if (!formData?.description || formData.description.trim().length < 10) {
      return { field: 'description', message: 'Description must be at least 10 characters long.', summary: 'Description min 10 chars' };
    }
    return null;
  }

  if (stepNumber === 6) {
    const cleanUpi = (formData?.upiId || '').trim();
    const cleanPayee = (formData?.payeeName || '').trim();
    const isValidVpa = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(cleanUpi);

    if (!cleanUpi) {
      return { field: 'upiId', message: 'Host UPI ID (VPA) is required.', summary: 'Enter UPI ID (e.g. mobile@upi)' };
    }

    if (!isValidVpa) {
      return { field: 'upiId', message: 'Invalid UPI ID format. Expected: username@bank.', summary: 'Invalid UPI ID format' };
    }

    if (!cleanPayee || cleanPayee.length < 2) {
      return { field: 'payeeName', message: 'Payee display name must be at least 2 characters.', summary: 'Payee name min 2 chars' };
    }

    if (cleanPayee.length > 20) {
      return { field: 'payeeName', message: 'Payee display name cannot exceed 20 characters.', summary: 'Payee name max 20 chars' };
    }

    return null;
  }

  return null;
};

export const validateHostStep = (stepNumber, formData, setFieldErrors = () => {}, shouldSetErrors = true) => {
  const error = getHostStepError(stepNumber, formData);
  if (error && shouldSetErrors) {
    setFieldErrors({ [error.field]: error.message });
    toast.error(error.summary || error.message, 'host-upload');
  }
  return !error;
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
