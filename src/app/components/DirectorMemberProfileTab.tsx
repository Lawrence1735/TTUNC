import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import productService from '../services/productService';
import { buildMtsReport } from '../utils/mtsReport';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './ui/tabs';
import { Badge } from './ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { CompleteReturnDialog } from './CompleteReturnDialog';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Shirt, Music, Package, TrendingUp, Users, Search, ChevronRight, Plus, FileText } from './ui/icons';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';
import { contractStatusLabel, STATUS_CLASSES, type ScholarshipContract } from './ScholarshipContractsPanel';
import { getScholarMemberStatus } from '../utils/status';

interface DirectorMemberProfileTabProps {
  activeScholars: number;
  renewalRate: number;
  assignedUniformsCount: number;
  assignedInstrumentsCount: number;
  isDanceClub: boolean;
  isMarchingBand: boolean;
  isGleeClub: boolean;
  isMajorettes: boolean;
  scholars: any[];
  scholarAssignments: Record<string, any>;
  traineeVoices: Record<string, string>;
  evaluations: any[];
  isReadyForEvaluation: (id: string) => boolean;
  setSelectedScholar: (s: any) => void;
  setShowScholarDialog: (v: boolean) => void;
  setSelectedScholarForPerformance: (s: any) => void;
  setShowPerformanceDialog: (v: boolean) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  scholarSearchTerm: string;
  setScholarSearchTerm: (v: string) => void;
  inventoryTab: string;
  setInventoryTab: (v: string) => void;
  filteredUniforms: any[];
  setSelectedUniform: (u: any) => void;
  setAssignScholarId: (v: string) => void;
  setShowViewUniformDialog: (v: boolean) => void;
  onAddInventoryItem?: (item: any) => void;
  instrumentFilters: any;
  setInstrumentFilters: (v: any) => void;
  instrumentTypes: string[];
  filteredInstruments: any[];
  setShowAssignInstrumentDialog: (v: boolean) => void;
  setSelectedInstrument: (i: any) => void;
  setShowViewInstrumentDialog: (v: boolean) => void;
  accessoryFilters: any;
  setAccessoryFilters: (v: any) => void;
  accessoryTypes: string[];
  filteredAccessories: any[];
  setShowAssignAccessoryDialog: (v: boolean) => void;
  setSelectedAccessory: (item: any) => void;
  setShowViewAccessoryDialog: (v: boolean) => void;
  pendingReturnItems?: any[];
  returnReviewItems?: any[];
  onUpdateInventoryItem?: (itemId: string, updates: any) => Promise<void> | void;
  onCompleteInventoryReturn?: (itemId: string, pieces?: Array<{ id: number; condition: 'excellent' | 'good' | 'fair' | 'needs_repair' | 'damaged' }>) => Promise<{ status?: string } | void> | { status?: string } | void;
}

const BAND_PARTS_GRID_CONFIG = [
  { key: 'headdress', label: 'Headdress', sizes: ['S', 'M', 'L', 'XL'] },
  { key: 'top', label: 'Top', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { key: 'pants', label: 'Pants', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { key: 'shoes', label: 'Shoes', sizes: ['6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12', '12.5', '13'] },
  { key: 'gloves', label: 'Gloves', sizes: ['S', 'M', 'L'] },
];

const MAJORETTE_PARTS_GRID_CONFIG = [
  { key: 'headdress', label: 'Headdress', sizes: ['S', 'M', 'L', 'XL'] },
  { key: 'dress', label: 'Dress', sizes: ['XS', 'S', 'M', 'L', 'XL'] },
];

const GLEECLUB_PARTS_GRID_CONFIG = [
  { key: 'top', label: 'Top', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { key: 'pants', label: 'Pants', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
];

type PhysicalUniformForm = {
  propertyTag: string;
  assignTo: string;
  parts: Record<string, { enabled: boolean; size: string }>;
};

const physicalUniformDraftKey = (setKey: string) => `uniformPhysicalDraft:${setKey}`;

const readPhysicalUniformDraft = (setKey: string): Partial<PhysicalUniformForm> | null => {
  try {
    const raw = window.sessionStorage.getItem(physicalUniformDraftKey(setKey));
    return raw ? (JSON.parse(raw) as Partial<PhysicalUniformForm>) : null;
  } catch {
    return null;
  }
};

const writePhysicalUniformDraft = (setKey: string, form: PhysicalUniformForm) => {
  try {
    window.sessionStorage.setItem(physicalUniformDraftKey(setKey), JSON.stringify(form));
  } catch {
    // Storage may be full or disabled; the dialog still works without a saved draft.
  }
};

const clearPhysicalUniformDraft = (setKey: string) => {
  try {
    window.sessionStorage.removeItem(physicalUniformDraftKey(setKey));
  } catch {
    // Ignore storage errors; nothing else depends on this key.
  }
};

export function DirectorMemberProfileTab({
  activeScholars,
  renewalRate,
  assignedUniformsCount,
  assignedInstrumentsCount,
  isDanceClub,
  isMarchingBand,
  isGleeClub,
  isMajorettes,
  scholars,
  traineeVoices,
  evaluations,
  setSelectedScholar,
  setShowScholarDialog,
  setSelectedScholarForPerformance,
  setShowPerformanceDialog,
  statusFilter,
  setStatusFilter,
  scholarSearchTerm,
  setScholarSearchTerm,
  inventoryTab,
  setInventoryTab,
  filteredUniforms,
  setSelectedUniform,
  setAssignScholarId,
  setShowViewUniformDialog,
  onAddInventoryItem,
  instrumentFilters,
  setInstrumentFilters,
  instrumentTypes,
  filteredInstruments,
  setShowAssignInstrumentDialog,
  setSelectedInstrument,
  setShowViewInstrumentDialog,
  accessoryFilters,
  setAccessoryFilters,
  accessoryTypes,
  filteredAccessories,
  setShowAssignAccessoryDialog,
  setSelectedAccessory,
  setShowViewAccessoryDialog,
  pendingReturnItems = [],
  returnReviewItems = [],
  onUpdateInventoryItem,
  onCompleteInventoryReturn,
}: DirectorMemberProfileTabProps) {
  const [selectedReturnReviewIds, setSelectedReturnReviewIds] = useState<string[]>([]);
  const [contracts, setContracts] = useState<ScholarshipContract[]>([]);
  const renewalTerm = { semester: '1st', year: new Date().getFullYear() };

  const loadContracts = useCallback(async () => {
    try {
      const response = await api.get<{ data: ScholarshipContract[] }>('scholarship/contracts');
      setContracts(response.data.data ?? []);
    } catch {
      toast.error('Failed to load renewal results.');
    }
  }, []);

  useEffect(() => {
    loadContracts();
  }, [loadContracts, evaluations]);

  const contractForScholar = (scholarId: string | number | undefined) =>
    contracts.find((contract) =>
      String(contract.user_id) === String(scholarId)
      && contract.semester === renewalTerm.semester
      && Number(contract.year) === renewalTerm.year
    );

  const renderRenewalResult = (scholar: any) => {
    const contract = contractForScholar(scholar.id);
    if (!contract) {
      return <span className="text-xs text-[#6c757d]">Not requested</span>;
    }
    return (
      <div className="space-y-1">
        <Badge variant="outline" className={STATUS_CLASSES[contract.status] ?? 'border-slate-300 text-slate-700'}>
          {contractStatusLabel(contract)}
        </Badge>
        {contract.eligibility_reason && (
          <p className="max-w-xs text-xs text-[#6c757d]">{contract.eligibility_reason}</p>
        )}
      </div>
    );
  };

  const [isMarkingSelectedReturns, setIsMarkingSelectedReturns] = useState(false);
  const [isExportingDisposal, setIsExportingDisposal] = useState(false);

  const handleExportDisposalReport = async () => {
    try {
      setIsExportingDisposal(true);
      const report = await productService.getTransferSlips();
      buildMtsReport(report).save('MTS-report.pdf');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Unable to export the MTS report.');
    } finally {
      setIsExportingDisposal(false);
    }
  };
  const [returnReviewTypeFilter, setReturnReviewTypeFilter] = useState<'all' | 'uniform' | 'instrument' | 'accessory'>('all');
  const allowedInventoryTypes = new Set([
    ...(!isDanceClub ? ['uniform'] : []),
    ...(isMarchingBand ? ['instrument'] : []),
    ...(isMajorettes ? ['accessory'] : []),
  ]);
  const groupReturnReviewItems = returnReviewItems.filter((item) =>
    allowedInventoryTypes.has(String(item.type || '').toLowerCase())
  );
  const groupPendingReturnItems = pendingReturnItems.filter((item) =>
    allowedInventoryTypes.has(String(item.type || '').toLowerCase())
  );
  const returnReviewTypeFilterOptions = [
    { value: 'all' as const, label: 'All', count: groupReturnReviewItems.length },
    ...(!isDanceClub
      ? [{
          value: 'uniform' as const,
          label: 'Uniforms',
          count: groupReturnReviewItems.filter((item) => String(item.type || '').toLowerCase() === 'uniform').length,
        }]
      : []),
    ...(isMarchingBand
      ? [{
          value: 'instrument' as const,
          label: 'Instruments',
          count: groupReturnReviewItems.filter((item) => String(item.type || '').toLowerCase() === 'instrument').length,
        }]
      : []),
    ...(isMajorettes
      ? [{
          value: 'accessory' as const,
          label: 'Accessories',
          count: groupReturnReviewItems.filter((item) => String(item.type || '').toLowerCase() === 'accessory').length,
        }]
      : []),
  ];
  const effectiveReturnReviewTypeFilter = returnReviewTypeFilterOptions.some(
    (filter) => filter.value === returnReviewTypeFilter
  ) ? returnReviewTypeFilter : 'all';
  const filteredReturnReviewItems = groupReturnReviewItems.filter((item) =>
    effectiveReturnReviewTypeFilter === 'all'
    || String(item.type || '').toLowerCase() === effectiveReturnReviewTypeFilter
  );

  const markSelectedItemsForReturn = async () => {
    if (!onUpdateInventoryItem || selectedReturnReviewIds.length === 0) return;

    setIsMarkingSelectedReturns(true);
    try {
      const results = await Promise.allSettled(
        selectedReturnReviewIds.map((id) =>
          Promise.resolve(onUpdateInventoryItem(id, { status: 'return_pending' }))
        )
      );
      const failedCount = results.filter((result) => result.status === 'rejected').length;
      if (failedCount > 0) {
        toast.error(`${failedCount} selected item(s) could not be marked for return. Review the error and try again.`);
      } else {
        toast.success('Selected items marked for return.');
      }
      setSelectedReturnReviewIds([]);
    } finally {
      setIsMarkingSelectedReturns(false);
    }
  };

  const getScholarshipPercentage = (scholar: any): number => {
    const directValue = Number(scholar?.scholarshipPercentage ?? scholar?.scholarship_percentage);
    if (Number.isFinite(directValue)) return directValue;

    const bestEvaluation = [...evaluations]
      .filter((evaluation: any) => {
        if (String(evaluation?.traineeId) !== String(scholar?.id)) return false;
        const evaluationType = String(evaluation?.evaluationType ?? evaluation?.evaluation_type ?? '').toLowerCase().trim();
        if (evaluationType === 'chapter') return false;
        if (evaluation?.chapterNumber || evaluation?.chapter_number) return false;
        return true;
      })
      .sort((a: any, b: any) => {
        const ratingA = Number(a?.rating ?? 0);
        const ratingB = Number(b?.rating ?? 0);
        if (ratingA !== ratingB) return ratingB - ratingA;
        const dateA = new Date(a?.date || a?.evaluation_date || a?.evaluationDate || 0).getTime();
        const dateB = new Date(b?.date || b?.evaluation_date || b?.evaluationDate || 0).getTime();
        if (dateA !== dateB) return dateB - dateA;
        return Number(b?.id || 0) - Number(a?.id || 0);
      })[0];

    const evaluationValue = Number(
      bestEvaluation?.scholarshipPercentage ?? bestEvaluation?.scholarship_percentage
    );
    return Number.isFinite(evaluationValue) ? evaluationValue : 0;
  };
  const toConditionLabel = (condition: string | null | undefined): 'Good' | 'Bad' => {
    const raw = String(condition || '').toLowerCase().trim();
    return raw === 'excellent' || raw === 'good' ? 'Good' : 'Bad';
  };
  const getAssignedScholarName = (item: any): string => {
    const directName = String(item?.assignedTo || '').trim();
    if (directName && !/^\d+$/.test(directName)) return directName;

    const assignedId = String(item?.userId || item?.assigned_to || item?.assignedTo || '').trim();
    if (!assignedId) return '-';

    const scholar = scholars.find((candidate) => String(candidate?.id || '') === assignedId);
    return scholar?.name || '-';
  };
  const getAssignedScholarId = (item: any): string => String(item?.userId || item?.assigned_to || '').trim();
  const getScholarLifecycleStatus = (scholar: any) =>
    getScholarMemberStatus(
      scholar?.memberStatus ?? scholar?.member_status,
      scholar?.isActive ?? scholar?.is_active,
    );

  const scholarOptions = useMemo(
    () => scholars.map((scholar) => ({ id: String(scholar?.id || ''), name: String(scholar?.name || '') })).filter((row) => row.id && row.name),
    [scholars]
  );

  const getPropertyTypeMeta = (rawType: string | null | undefined) => {
    const normalized = String(rawType || '').toLowerCase().trim();
    if (normalized === 'company-property' || normalized === 'unc-property') {
      return { label: 'UNC Property', className: 'bg-[#7A1E1E]/10 text-[#7A1E1E] border border-[#7A1E1E]/25' };
    }
    if (normalized === 'own-property' || normalized === 'personal-owned' || normalized === 'personal') {
      return { label: 'Personal Owned', className: 'bg-blue-50 text-blue-700 border border-blue-200' };
    }
    return { label: 'Unspecified', className: 'bg-slate-50 text-slate-600 border border-slate-200' };
  };

  const formatCreatedDate = (rawDate: Date | string | number | null | undefined): string => {
    if (!rawDate) return 'No date';
    const date = rawDate instanceof Date ? rawDate : new Date(rawDate);
    if (Number.isNaN(date.getTime())) return 'No date';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const UNIFORM_META_PREFIX = 'TTUNC_UNIFORM_META::';
  const parseUniformMeta = (description: unknown): { parts?: Array<{ key: string; size: string; serialNumber?: string }> } | null => {
    const raw = String(description || '').trim();
    if (!raw.startsWith(UNIFORM_META_PREFIX)) return null;
    const payload = raw.slice(UNIFORM_META_PREFIX.length);
    try {
      const parsed = JSON.parse(payload);
      if (parsed && typeof parsed === 'object') return parsed;
      return null;
    } catch {
      return null;
    }
  };

  const partsGridConfig = useMemo(() => {
    if (isMarchingBand) return BAND_PARTS_GRID_CONFIG;
    if (isGleeClub) return GLEECLUB_PARTS_GRID_CONFIG;
    return MAJORETTE_PARTS_GRID_CONFIG;
  }, [isMarchingBand, isGleeClub]);

  const buildDefaultPartsState = (includedPartKeys?: string[]) =>
    partsGridConfig.reduce((acc, item) => {
      const shouldEnable = includedPartKeys
        ? includedPartKeys.includes(item.key)
        : true;
      acc[item.key] = { enabled: shouldEnable, size: item.sizes[0] };
      return acc;
    }, {} as Record<string, { enabled: boolean; size: string }>);

  const [showCreateUniformTemplateModal, setShowCreateUniformTemplateModal] = useState(false);
  const [uniformTemplates, setUniformTemplates] = useState<Array<{
    key: string;
    setName: string;
    propertyType: string;
    dateCreated: Date;
    includedParts: string[];
  }>>([]);
  const [uniformTemplateForm, setUniformTemplateForm] = useState<{
    setName: string;
    propertyType: 'unc-property' | 'personal-owned';
    includedParts: Record<string, boolean>;
  }>({
    setName: '',
    propertyType: 'unc-property',
    includedParts: partsGridConfig.reduce((acc, item) => {
      acc[item.key] = true;
      return acc;
    }, {} as Record<string, boolean>),
  });

  const [selectedUniformSetKey, setSelectedUniformSetKey] = useState<string | null>(null);
  const uniformSetDetailRef = useRef<HTMLDivElement | null>(null);
  const handleSelectUniformSet = (key: string) => {
    setSelectedUniformSetKey(key);
    requestAnimationFrame(() => {
      uniformSetDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const [showAddPhysicalUniformModal, setShowAddPhysicalUniformModal] = useState(false);
  const [completingReturnId, setCompletingReturnId] = useState<string | null>(null);
  const [returnDialogProduct, setReturnDialogProduct] = useState<{ id: string; name: string } | null>(null);
  const [localPhysicalUniforms, setLocalPhysicalUniforms] = useState<Record<string, any[]>>({});
  const [physicalUniformForm, setPhysicalUniformForm] = useState<PhysicalUniformForm>({
    propertyTag: '',
    assignTo: '',
    parts: buildDefaultPartsState(),
  });

  useEffect(() => {
    productService.getUniformTemplates()
      .then((rows) => setUniformTemplates(rows.map((row) => ({
        key: row.set_name.trim().toLowerCase(),
        setName: row.set_name,
        propertyType: row.property_type,
        dateCreated: row.created_at ? new Date(row.created_at) : new Date(),
        includedParts: row.parts,
      }))))
      .catch(() => toast.error('Could not load uniform templates.'));
  }, []);

  const uniformSetRows = useMemo(() => {
    const grouped = new Map<string, {
      key: string;
      setName: string;
      propertyType: string;
      dateCreated?: Date;
      total: number;
      assigned: number;
      items: any[];
      includedPartsSet: Set<string>;
    }>();

    filteredUniforms.forEach((uniform) => {
      const setName = String(uniform?.uniformSet || uniform?.itemName || uniform?.name || 'General Uniform Set').trim();
      const key = setName.toLowerCase();
      const current = grouped.get(key) || {
        key,
        setName,
        propertyType: String(uniform?.propertyType || ''),
        dateCreated: undefined,
        total: 0,
        assigned: 0,
        items: [],
        includedPartsSet: new Set<string>(),
      };

      const createdRaw = uniform?.createdAt || uniform?.created_at || uniform?.updatedAt || uniform?.updated_at || uniform?.assignedDate;
      const createdDate = createdRaw ? new Date(createdRaw) : undefined;
      if (createdDate && !Number.isNaN(createdDate.getTime())) {
        if (!current.dateCreated || createdDate.getTime() < current.dateCreated.getTime()) {
          current.dateCreated = createdDate;
        }
      }

      const persistedMeta = parseUniformMeta(uniform?.description);
      const persistedParts = Array.isArray(persistedMeta?.parts) ? persistedMeta?.parts : [];
      const uiParts = Array.isArray(uniform?.parts) ? uniform.parts : [];
      const mergedParts = uiParts.length > 0 ? uiParts : persistedParts;

      if (Array.isArray(mergedParts)) {
        mergedParts.forEach((part: any) => {
          const partKey = String(part?.key || '').trim();
          if (partKey) current.includedPartsSet.add(partKey);
        });
      }

      current.total += 1;
      if (String(uniform?.status || '').toLowerCase() === 'assigned') current.assigned += 1;
      current.items.push(uniform);
      grouped.set(key, current);
    });

    uniformTemplates.forEach((template) => {
      const existing = grouped.get(template.key);
      if (existing) {
        if (!existing.propertyType) existing.propertyType = template.propertyType;
        if (!existing.dateCreated) existing.dateCreated = template.dateCreated;
        template.includedParts.forEach((partKey) => existing.includedPartsSet.add(partKey));
        grouped.set(template.key, existing);
        return;
      }

      grouped.set(template.key, {
        key: template.key,
        setName: template.setName,
        propertyType: template.propertyType,
        dateCreated: template.dateCreated,
        total: 0,
        assigned: 0,
        items: [],
        includedPartsSet: new Set(template.includedParts),
      });
    });

    return Array.from(grouped.values())
      .map((row) => {
        const drafts = localPhysicalUniforms[row.key] || [];
        const draftAssigned = drafts.filter((entry) => String(entry?.status || '').toLowerCase() === 'assigned').length;
        const includedParts = row.includedPartsSet.size > 0
          ? Array.from(row.includedPartsSet)
          : partsGridConfig.map((part) => part.key);

        return {
          ...row,
          includedParts,
          total: row.total + drafts.length,
          assigned: row.assigned + draftAssigned,
        };
      })
      .sort((a, b) => {
        const dateA = a.dateCreated ? a.dateCreated.getTime() : 0;
        const dateB = b.dateCreated ? b.dateCreated.getTime() : 0;
        if (dateA !== dateB) return dateB - dateA;
        return a.setName.localeCompare(b.setName);
      });
  }, [filteredUniforms, uniformTemplates, localPhysicalUniforms, partsGridConfig]);

  const selectedUniformSet = useMemo(
    () => (selectedUniformSetKey ? uniformSetRows.find((row) => row.key === selectedUniformSetKey) || null : null),
    [selectedUniformSetKey, uniformSetRows]
  );

  const selectedSetParts = useMemo(() => {
    if (!selectedUniformSet) return partsGridConfig;
    const included = new Set(selectedUniformSet.includedParts || []);
    const scoped = partsGridConfig.filter((part) => included.has(part.key));
    return scoped.length > 0 ? scoped : partsGridConfig;
  }, [partsGridConfig, selectedUniformSet]);

  const existingUniformSerials = useMemo(() => {
    const serials = new Set<string>();
    filteredUniforms.forEach((uniform) => {
      String(uniform?.serialNumber || uniform?.serial_number || '')
        .split(',')
        .forEach((value) => {
          const serial = value.trim().toUpperCase();
          if (serial) serials.add(serial);
        });
      const parts = [
        ...(Array.isArray(uniform?.parts) ? uniform.parts : []),
        ...(parseUniformMeta(uniform?.description)?.parts || []),
      ];
      parts.forEach((part: any) => {
        const serial = String(part?.serialNumber || '').trim().toUpperCase();
        if (serial) serials.add(serial);
      });
    });
    return serials;
  }, [filteredUniforms]);

  const previewPieceSerials = useMemo(() => {
    const previews: Record<string, string> = {};
    const letters = (selectedUniformSet?.setName || '').replace(/[^a-zA-Z]/g, '');
    if (!letters) return previews;
    const yearAndName = `${letters[0]}${letters[letters.length - 1]}`.toUpperCase() + String(new Date().getFullYear()).slice(-2);
    const lastUsedBySeries = new Map<string, number>();
    selectedSetParts.forEach((part) => {
      if (!physicalUniformForm.parts[part.key]?.enabled) return;
      const prefix = `${yearAndName}${part.key.charAt(0).toUpperCase()}`;
      if (!lastUsedBySeries.has(prefix)) {
        let max = 0;
        existingUniformSerials.forEach((serial) => {
          const sequence = serial.slice(prefix.length);
          if (serial.startsWith(prefix) && /^\d{3}$/.test(sequence)) max = Math.max(max, Number(sequence));
        });
        lastUsedBySeries.set(prefix, max);
      }
      const next = (lastUsedBySeries.get(prefix) || 0) + 1;
      lastUsedBySeries.set(prefix, next);
      previews[part.key] = `${prefix}${String(next).padStart(3, '0')}`;
    });
    return previews;
  }, [selectedUniformSet, selectedSetParts, physicalUniformForm.parts, existingUniformSerials]);

  const resetPhysicalUniformForm = () => {
    setPhysicalUniformForm({
      propertyTag: '',
      assignTo: '',
      parts: buildDefaultPartsState(selectedUniformSet?.includedParts),
    });
  };

  const openAddPhysicalUniformModal = () => {
    if (!selectedUniformSet) return;
    const saved = readPhysicalUniformDraft(selectedUniformSet.key);
    if (saved) {
      const defaults = buildDefaultPartsState(selectedUniformSet.includedParts);
      setPhysicalUniformForm({
        propertyTag: typeof saved.propertyTag === 'string' ? saved.propertyTag : '',
        assignTo: typeof saved.assignTo === 'string' ? saved.assignTo : '',
        parts: Object.keys(defaults).reduce((acc, key) => {
          acc[key] = { ...defaults[key], ...(saved.parts?.[key] || {}) };
          return acc;
        }, {} as PhysicalUniformForm['parts']),
      });
    } else {
      resetPhysicalUniformForm();
    }
    setShowAddPhysicalUniformModal(true);
  };

  useEffect(() => {
    if (!showAddPhysicalUniformModal || !selectedUniformSet) return;
    writePhysicalUniformDraft(selectedUniformSet.key, physicalUniformForm);
  }, [physicalUniformForm, showAddPhysicalUniformModal, selectedUniformSet?.key]);

  const saveUniformTemplate = async () => {
    const setName = uniformTemplateForm.setName.trim();
    const key = setName.toLowerCase();
    const includedParts = Object.entries(uniformTemplateForm.includedParts)
      .filter(([, included]) => included)
      .map(([partKey]) => partKey);

    if (!setName || includedParts.length === 0) return;

    const existing = uniformSetRows.find((row) => row.key === key);
    if (!existing) {
      try {
        const saved = await productService.createUniformTemplate({
          set_name: setName,
          property_type: uniformTemplateForm.propertyType,
          parts: includedParts,
        });
        setUniformTemplates((prev) => [
          ...prev.filter((template) => template.key !== key),
          {
            key,
            setName: saved.set_name,
            propertyType: saved.property_type,
            dateCreated: saved.created_at ? new Date(saved.created_at) : new Date(),
            includedParts: saved.parts,
          },
        ]);
      } catch (error) {
        toast.error('Could not save uniform template. Please try again.');
        return;
      }
    }

    setSelectedUniformSetKey(key);
    setShowCreateUniformTemplateModal(false);
    setUniformTemplateForm({
      setName: '',
      propertyType: 'unc-property',
      includedParts: partsGridConfig.reduce((acc, item) => {
        acc[item.key] = true;
        return acc;
      }, {} as Record<string, boolean>),
    });
  };

  const isPersonalOwnedSet = selectedUniformSet?.propertyType === 'personal-owned';

  const savePhysicalUniformDraft = async () => {
    if (!selectedUniformSet) return;
    const selectedParts = selectedSetParts
      .filter((part) => Boolean(physicalUniformForm.parts[part.key]?.enabled))
      .map((part) => ({
        key: part.key,
        label: part.label,
        size: physicalUniformForm.parts[part.key]?.size || part.sizes[0],
      }));

    if (!isPersonalOwnedSet && !physicalUniformForm.propertyTag.trim()) return;
    if (selectedParts.length === 0) return;

    const newDraft = {
      id: `draft-${Date.now()}`,
      serialNumber: '',
      propertyTag: isPersonalOwnedSet ? '' : physicalUniformForm.propertyTag.trim(),
      isPersonalOwned: isPersonalOwnedSet,
      condition: 'good' as const,
      assignTo: physicalUniformForm.assignTo,
      parts: selectedParts,
      createdAt: new Date(),
      status: physicalUniformForm.assignTo ? 'assigned' : 'available',
    };

    if (onAddInventoryItem) {
      const metaDescription = `${UNIFORM_META_PREFIX}${JSON.stringify({ parts: selectedParts })}`;
      await Promise.resolve(onAddInventoryItem({
        itemName: selectedUniformSet.setName,
        name: selectedUniformSet.setName,
        type: 'uniform',
        quantity: 1,
        serialNumber: newDraft.serialNumber,
        propertyTag: newDraft.propertyTag,
        isPersonalOwned: newDraft.isPersonalOwned,
        propertyType: selectedUniformSet.propertyType || 'unc-property',
        uniformSet: selectedUniformSet.setName,
        userId: newDraft.assignTo || '',
        status: newDraft.status,
        condition: newDraft.condition,
        description: metaDescription,
        pieces: selectedParts.map((part) => ({
          key: part.key,
          label: part.label,
          size: part.size,
        })),
      }));
      clearPhysicalUniformDraft(selectedUniformSet.key);
      setShowAddPhysicalUniformModal(false);
      return;
    }

    setLocalPhysicalUniforms((prev) => ({
      ...prev,
      [selectedUniformSet.key]: [...(prev[selectedUniformSet.key] || []), newDraft],
    }));
    clearPhysicalUniformDraft(selectedUniformSet.key);
    setShowAddPhysicalUniformModal(false);
  };

  const selectedUniformSetEntries = selectedUniformSet
    ? [
        ...selectedUniformSet.items,
        ...(localPhysicalUniforms[selectedUniformSet.key] || []),
      ]
    : [];


  return (
          <TabsContent value="member-profile" id="tab-panel-member-profile" role="tabpanel" aria-label="Member Profile" className="space-y-6">
            {/* Quick Stats */}
            <div className={`grid grid-cols-1 gap-4 w-full ${isMarchingBand ? 'sm:grid-cols-2 lg:grid-cols-4' : isDanceClub ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
              <DashboardQuickStatCard
                label="Active Scholars"
                value={activeScholars}
                active={statusFilter === 'active'}
                onClick={() => setStatusFilter(statusFilter === 'active' ? 'all' : 'active')}
              />

              <DashboardQuickStatCard
                label="Scholar Renewal Rate"
                value={`${renewalRate}%`}
                onClick={() => {
                  setStatusFilter('all');
                  document.getElementById('scholar-directory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />

              {!isDanceClub && (
                <DashboardQuickStatCard
                  label="Assigned Uniforms"
                  value={assignedUniformsCount}
                  onClick={() => setInventoryTab('uniforms')}
                />
              )}
              {isMarchingBand && (
                <DashboardQuickStatCard
                  label="Assigned Instruments"
                  value={assignedInstrumentsCount}
                  onClick={() => setInventoryTab('instruments')}
                />
              )}
            </div>

            {/* Merged Scholar Directory & Evaluation */}
            <Card id="scholar-directory" className="border-[1.6px] border-[#e0e0e0] shadow-md">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center">
                      <Users className="w-5 h-5 mr-2" />
                      Scholar Management
                    </CardTitle>
                    <CardDescription>Scholar profiles and contact information</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {/* Search Bar and Status Filter */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="relative" style={{ width: "420px", maxWidth: "100%" }}>
                    <Search style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", width: 13, height: 13, color: "#94A3B8", pointerEvents: "none", zIndex: 10 }} />
                    <Input
                      type="text"
                      placeholder="Search by name or student ID..."
                      value={scholarSearchTerm}
                      onChange={(e) => setScholarSearchTerm(e.target.value)}
                      style={{ paddingLeft: 36, height: 42, borderRadius: 10, border: "1px solid #CBD5E1", background: "#F8FAFC" }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap", marginLeft: "auto", maxWidth: "100%" }}>
                    <label htmlFor="scholar-status-filter" style={{ fontSize: 12, fontWeight: 600, color: "#475569", whiteSpace: "nowrap" }}>Filter by Status:</label>
                    <select
                      id="scholar-status-filter"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      style={{
                        width: 180,
                        maxWidth: "100%",
                        minWidth: 0,
                        height: 42,
                        padding: "8px 12px",
                        borderRadius: 6,
                        border: "1px solid #E2E8F0",
                        background: "#F8FAFC",
                        fontSize: 12,
                        fontWeight: 500,
                        color: "#0F172A",
                        cursor: "pointer",
                        appearance: "none",
                        paddingRight: 24,
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394A3B8' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "right 8px center",
                      }}
                    >
                      <option value="all">All Scholars</option>
                      <option value="active">Active Only</option>
                      <option value="inactive">Inactive / Graduated</option>
                    </select>
                  </div>
                </div>

                {scholars.length === 0 ? (
                  <p className="text-center text-[#6c757d] py-8">
                    {scholarSearchTerm ? 'No scholars match your search' : statusFilter === 'all' ? 'No scholars found' : `No ${statusFilter} scholars found`}
                  </p>
                ) : (
                  <>
                    {/* Mobile: tappable card list */}
                    <div className="md:hidden space-y-2 overflow-y-auto max-h-[640px]">
                      {scholars.map((scholar) => {
                        const scholarStatus = getScholarLifecycleStatus(scholar);
                        const scholarshipPercentage = getScholarshipPercentage(scholar);
                        return (
                          <div key={scholar.id} className="border border-[#e0e0e0] rounded-lg overflow-hidden">
                            <div
                              className="p-3 cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors"
                              onClick={() => { setSelectedScholar(scholar); setShowScholarDialog(true); }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm text-[#1a1a1a] truncate">{scholar.name}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge className={
                                    scholarStatus === 'active'
                                      ? 'bg-green-600 text-[10px]'
                                      : scholarStatus === 'graduated'
                                        ? 'bg-blue-600 text-[10px]'
                                        : 'bg-gray-500 text-[10px]'
                                  }>
                                    {scholarStatus === 'active' ? 'Active' : scholarStatus === 'graduated' ? 'Graduated' : 'Inactive'}
                                  </Badge>
                                  <ChevronRight className="w-4 h-4 text-[#6c757d]" />
                                </div>
                              </div>
                              <p className="text-xs text-[#6c757d] mt-1">{scholar.studentId} · {scholarshipPercentage}% scholarship</p>
                              <div className="mt-2">{renderRenewalResult(scholar)}</div>
                            </div>
                            <div
                              className="px-3 py-2 bg-gray-50 border-t border-[#e0e0e0] flex items-center justify-between cursor-pointer hover:bg-[#7A1E1E]/5 active:bg-[#7A1E1E]/10 transition-colors"
                              onClick={() => {
                                const resolvedScholarship = getScholarshipPercentage(scholar);
                                setSelectedScholarForPerformance({
                                  ...scholar,
                                  scholarshipPercentage: resolvedScholarship,
                                });
                                setShowPerformanceDialog(true);
                              }}
                            >
                              <span className="text-xs text-[#7A1E1E]">View Performance</span>
                              <TrendingUp className="w-3 h-3 text-[#7A1E1E]" />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop: clickable table */}
                    <div className="hidden md:block">
                      <Table className="min-w-max" containerClassName="max-h-[600px] overflow-y-auto">
                        <TableHeader className="sticky top-0 bg-white z-10">
                          <TableRow>
                            <TableHead>Name</TableHead>
                            {!isMajorettes && !isDanceClub && (
                              <TableHead>{isGleeClub ? 'Voice Part' : 'Instrument'}</TableHead>
                            )}
                            <TableHead>Status</TableHead>
                            <TableHead>Scholarship</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {scholars.map((scholar) => {
                            const scholarStatus = getScholarLifecycleStatus(scholar);
                            const scholarshipPercentage = getScholarshipPercentage(scholar);
                            const assignment = isGleeClub
                              ? scholar.assignedVoice || traineeVoices[scholar.id!] || '—'
                              : scholar.assignedInstrument || '—';
                            return (
                              <TableRow key={scholar.id} className="hover:bg-gray-50">
                                <TableCell className="font-medium cursor-pointer" onClick={() => { setSelectedScholar(scholar); setShowScholarDialog(true); }}>{scholar.name}</TableCell>
                                {!isMajorettes && !isDanceClub && <TableCell>{assignment}</TableCell>}
                                <TableCell>
                                  <Badge className={
                                    scholarStatus === 'active'
                                      ? 'bg-green-600'
                                      : scholarStatus === 'graduated'
                                        ? 'bg-blue-600'
                                        : 'bg-gray-500'
                                  }>
                                    {scholarStatus === 'active' ? 'Active' : scholarStatus === 'graduated' ? 'Graduated' : 'Inactive'}
                                  </Badge>
                                </TableCell>
                                <TableCell>{scholarshipPercentage}%</TableCell>
                                <TableCell className="text-right">
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        const resolvedScholarship = getScholarshipPercentage(scholar);
                                        setSelectedScholarForPerformance({
                                          ...scholar,
                                          scholarshipPercentage: resolvedScholarship,
                                        });
                                        setShowPerformanceDialog(true);
                                      }}
                                      className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                                    >
                                      <TrendingUp className="w-3 h-3 mr-1" />
                                      View Performance
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Inventory Management */}
            {!isDanceClub && (
            <Card className="border-[1.6px] border-[#e0e0e0] shadow-md">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <CardTitle>Inventory Management</CardTitle>
                    <CardDescription>Manage inventory available to your talent group, assignments, and returns</CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleExportDisposalReport}
                    disabled={isExportingDisposal}
                    className="h-9 shrink-0"
                  >
                    <FileText className="mr-2 h-4 w-4" />
                    {isExportingDisposal ? 'Exporting…' : 'Export MTS (PDF)'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs value={inventoryTab} onValueChange={setInventoryTab} className="mb-6">
                  <TabsList className="bg-white border border-[#E0E0E0] p-1 gap-1 overflow-x-auto scrollbar-hide h-auto w-full justify-start">
                    <TabsTrigger
                      value="uniforms"
                      className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
                    >
                      <Shirt className="w-4 h-4 sm:mr-2" />
                      <span className="hidden sm:inline">Uniforms</span>
                    </TabsTrigger>
                    {isMarchingBand && (
                      <TabsTrigger
                        value="instruments"
                        className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
                      >
                        <Music className="w-4 h-4 sm:mr-2" />
                        <span className="hidden sm:inline">Instruments</span>
                      </TabsTrigger>
                    )}
                    {isMajorettes && (
                      <TabsTrigger
                        value="accessories"
                        className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
                      >
                        <Package className="w-4 h-4 sm:mr-2" />
                        <span className="hidden sm:inline">Accessories</span>
                      </TabsTrigger>
                    )}
                    <TabsTrigger
                      value="returns"
                      className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
                    >
                      <span>Returns{(groupReturnReviewItems.length + groupPendingReturnItems.length) > 0
                        ? ` (${groupReturnReviewItems.length + groupPendingReturnItems.length})`
                        : ''}</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {inventoryTab === 'returns' && (
                  <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                  <div className="overflow-hidden rounded-lg border border-[#e0e0e0] bg-white">
                    <div className="flex flex-col gap-3 border-b border-[#e0e0e0] bg-[#fcfcfd] px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold text-[#1a1a1a]">Return Review Needed</p>
                        <p className="text-xs text-[#6c757d]">Select items to mark for return.</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex max-w-full gap-1 rounded-md border border-[#E0E0E0] bg-white p-1" role="group" aria-label="Filter return review by item type">
                          {returnReviewTypeFilterOptions.map((filter) => (
                            <Button
                              key={filter.value}
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-pressed={effectiveReturnReviewTypeFilter === filter.value}
                              onClick={() => {
                                setReturnReviewTypeFilter(filter.value);
                                setSelectedReturnReviewIds([]);
                              }}
                              className={`h-auto min-h-0 shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm sm:px-4 ${
                                returnReviewTypeFilter === filter.value
                                  ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919] hover:text-white'
                                  : 'text-[#6c757d]'
                              }`}
                            >
                              {filter.label} ({filter.count})
                            </Button>
                          ))}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!onUpdateInventoryItem || selectedReturnReviewIds.length === 0 || isMarkingSelectedReturns}
                          onClick={() => void markSelectedItemsForReturn()}
                          className="w-full bg-[#7A1E1E] hover:bg-[#6A1919] sm:w-auto"
                        >
                          {isMarkingSelectedReturns ? 'Marking...' : `Mark Selected (${selectedReturnReviewIds.length})`}
                        </Button>
                      </div>
                    </div>
                    {filteredReturnReviewItems.length > 0 ? (
                    <div>
                      <Table className="min-w-[520px]" containerClassName="h-[500px] overflow-y-auto">
                        <TableHeader className="sticky top-0 bg-white z-10">
                          <TableRow>
                            <TableHead className="w-12">Select</TableHead>
                            <TableHead>Item</TableHead>
                            <TableHead>Assigned To</TableHead>
                            <TableHead>Review Reason</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredReturnReviewItems.map((item) => {
                            const itemId = String(item.id);
                            const checked = selectedReturnReviewIds.includes(itemId);
                            return (
                              <TableRow key={itemId}>
                                <TableCell>
                                  <input
                                    type="checkbox"
                                    className="!m-0 !inline-block !h-4 !min-h-4 !w-4 !min-w-4 !appearance-auto !p-0"
                                    checked={checked}
                                    disabled={!onUpdateInventoryItem || isMarkingSelectedReturns}
                                    onChange={(event) => {
                                      setSelectedReturnReviewIds((current) =>
                                        event.target.checked
                                          ? [...current, itemId]
                                          : current.filter((id) => id !== itemId)
                                      );
                                    }}
                                    aria-label={`Select ${item.itemName || item.name || 'inventory item'} for return`}
                                  />
                                </TableCell>
                                <TableCell>
                                  <p className="font-medium text-[#1a1a1a]">{item.itemName || item.name || 'Inventory Item'}</p>
                                  <p className="text-xs text-[#6c757d]">{item.serialNumber || 'No serial'}</p>
                                </TableCell>
                                <TableCell>{getAssignedScholarName(item)}</TableCell>
                                <TableCell className="whitespace-normal text-xs text-[#6c757d]">
                                  {item.returnReviewReason || '—'}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    ) : (
                      <p className="flex h-[500px] items-center justify-center px-4 text-center text-sm text-[#6c757d]">
                        {groupReturnReviewItems.length === 0
                          ? 'No items need return review.'
                          : `No ${effectiveReturnReviewTypeFilter === 'uniform' ? 'uniforms' : effectiveReturnReviewTypeFilter === 'instrument' ? 'instruments' : 'accessories'} need return review.`}
                      </p>
                    )}
                  </div>

                  <div className="overflow-hidden rounded-lg border border-[#e0e0e0] bg-white">
                    <div className="border-b border-[#e0e0e0] bg-[#fcfcfd] px-4 py-3">
                      <p className="text-sm font-semibold text-[#1a1a1a]">Pending Returns ({groupPendingReturnItems.length})</p>
                    </div>
                    {groupPendingReturnItems.length > 0 ? (
                    <div>
                      <Table className="min-w-[480px]" containerClassName="h-[500px] overflow-y-auto">
                        <TableHeader className="sticky top-0 bg-white z-10">
                          <TableRow>
                            <TableHead>Item</TableHead>
                            <TableHead>Assigned To</TableHead>
                            <TableHead className="text-right">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {groupPendingReturnItems.map((item) => (
                            <TableRow key={String(item.id)}>
                              <TableCell>
                                <p className="font-medium text-[#1a1a1a]">{item.itemName || item.name || 'Inventory Item'}</p>
                                <p className="text-xs text-[#6c757d]">{item.serialNumber || 'No serial'}</p>
                              </TableCell>
                              <TableCell>{getAssignedScholarName(item)}</TableCell>
                              <TableCell className="text-right">
                                {onCompleteInventoryReturn && (
                                  <Button
                                    size="sm"
                                    className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                                    disabled={completingReturnId === String(item.id)}
                                    onClick={async () => {
                                      if (item.type === 'uniform') {
                                        setReturnDialogProduct({ id: String(item.id), name: item.itemName || item.name || 'Uniform set' });
                                        return;
                                      }
                                      try {
                                        setCompletingReturnId(String(item.id));
                                        await Promise.resolve(onCompleteInventoryReturn(String(item.id)));
                                      } catch (error: any) {
                                        const message = error?.response?.data?.message || error?.message || 'Failed to complete return.';
                                        if (typeof window !== 'undefined' && window.alert) {
                                          window.alert(message);
                                        }
                                      } finally {
                                        setCompletingReturnId(null);
                                      }
                                    }}
                                  >
                                    {completingReturnId === String(item.id) ? 'Completing...' : 'Complete Return'}
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    ) : (
                      <p className="flex h-[500px] items-center justify-center px-4 text-center text-sm text-[#6c757d]">
                        No returns are pending.
                      </p>
                    )}
                  </div>
                  </div>
                )}

                <CompleteReturnDialog
                  open={returnDialogProduct !== null}
                  onOpenChange={(open) => { if (!open) setReturnDialogProduct(null); }}
                  productId={returnDialogProduct ? Number(returnDialogProduct.id) : null}
                  productName={returnDialogProduct?.name ?? 'Uniform set'}
                  onConfirm={async (pieces) => {
                    if (!returnDialogProduct || !onCompleteInventoryReturn) return;
                    await Promise.resolve(onCompleteInventoryReturn(returnDialogProduct.id, pieces));
                    setReturnDialogProduct(null);
                  }}
                />

                {/* Uniforms Tab */}
                {inventoryTab === 'uniforms' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#1a1a1a]">Uniform Sets</p>
                        <p className="text-xs text-[#6c757d]">Create a template first, then open the set to create pieces, sizes, and assignment.</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          onClick={() => setShowCreateUniformTemplateModal(true)}
                          className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                        >
                          <Plus className="w-4 h-4 mr-2" />
                          Create Uniform Template
                        </Button>
                      </div>
                    </div>

                    <Dialog open={showCreateUniformTemplateModal} onOpenChange={setShowCreateUniformTemplateModal}>
                      <DialogContent className="max-w-[96vw] sm:max-w-xl">
                        <DialogHeader>
                          <DialogTitle>Create Uniform Template</DialogTitle>
                          <DialogDescription>
                            Set up the template using only name, property type, and included pieces.
                          </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4">
                          <div>
                            <p className="text-xs font-medium text-[#6c757d] mb-1">Uniform Name</p>
                            <Input
                              value={uniformTemplateForm.setName}
                              onChange={(e) => setUniformTemplateForm((prev) => ({ ...prev, setName: e.target.value }))}
                              placeholder="e.g., Standard Security Guard Set"
                            />
                          </div>

                          <div>
                            <p className="text-xs font-medium text-[#6c757d] mb-1">Property Type</p>
                            <Select
                              value={uniformTemplateForm.propertyType}
                              onValueChange={(value: 'unc-property' | 'personal-owned') => setUniformTemplateForm((prev) => ({ ...prev, propertyType: value }))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select property type" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unc-property">UNC Property</SelectItem>
                                <SelectItem value="personal-owned">Personal Owned</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="rounded-lg border border-[#e0e0e0] p-3 bg-[#fcfcfd]">
                            <p className="text-xs font-medium text-[#6c757d] mb-2">Pieces Included</p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {partsGridConfig.map((piece) => (
                                <label key={piece.key} className="inline-flex items-center gap-2 rounded-md border border-[#e5e7eb] px-2.5 py-2 bg-white cursor-pointer">
                                  <input
                                    type="checkbox"
                                    className="h-4 w-4"
                                    checked={Boolean(uniformTemplateForm.includedParts[piece.key])}
                                    onChange={(e) => setUniformTemplateForm((prev) => ({
                                      ...prev,
                                      includedParts: {
                                        ...prev.includedParts,
                                        [piece.key]: e.target.checked,
                                      },
                                    }))}
                                  />
                                  <span className="text-sm text-[#1a1a1a]">{piece.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>

                        <DialogFooter className="flex-row justify-end gap-2">
                          <Button variant="outline" onClick={() => setShowCreateUniformTemplateModal(false)}>Cancel</Button>
                          <Button
                            onClick={saveUniformTemplate}
                            disabled={!uniformTemplateForm.setName.trim() || !Object.values(uniformTemplateForm.includedParts).some(Boolean)}
                            className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                          >
                            Create Template
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>

                    {uniformSetRows.length === 0 ? (
                      <p className="text-center text-[#6c757d] py-8 text-sm">No uniform sets found.</p>
                    ) : (
                      <>
                        <div>
                          <Table className="min-w-[920px]" containerClassName="h-[500px] overflow-y-auto">
                            <TableHeader className="sticky top-0 bg-white z-10">
                              <TableRow>
                                <TableHead>Uniform Set Name</TableHead>
                                <TableHead>Property Type</TableHead>
                                <TableHead>Date Created</TableHead>
                                <TableHead>Availability Indicator</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {uniformSetRows.map((row) => {
                                const availabilityPct = row.total > 0 ? Math.round((row.assigned / row.total) * 100) : 0;
                                const propertyMeta = getPropertyTypeMeta(row.propertyType);
                                const active = selectedUniformSetKey === row.key;
                                return (
                                  <TableRow
                                    key={row.key}
                                    className={`cursor-pointer transition-colors ${active ? 'bg-[#7A1E1E]/5' : 'hover:bg-gray-50'}`}
                                    onClick={() => handleSelectUniformSet(row.key)}
                                  >
                                    <TableCell className="font-medium text-[#1a1a1a]">{row.setName}</TableCell>
                                    <TableCell>
                                      <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${propertyMeta.className}`}>
                                        {propertyMeta.label}
                                      </span>
                                    </TableCell>
                                    <TableCell className="text-sm text-[#4b5563]">{formatCreatedDate(row.dateCreated)}</TableCell>
                                    <TableCell>
                                      <div className="min-w-[240px]">
                                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                          <div className="h-full rounded-full bg-[#7A1E1E]" style={{ width: `${availabilityPct}%` }} />
                                        </div>
                                        <div className="mt-2 text-xs">
                                          <span className="font-semibold text-[#7A1E1E]">{row.assigned}</span>
                                          <span className="text-[#6c757d]"> / </span>
                                          <span className="font-medium text-[#0f172a]">{row.total}</span>
                                          <span className="text-[#6c757d]"> Assigned</span>
                                        </div>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        {selectedUniformSet && (
                          <div ref={uniformSetDetailRef} className="grid grid-cols-1 xl:grid-cols-[1.1fr_1.3fr] gap-4 rounded-xl border border-[#e0e0e0] p-4 bg-[#fcfcfd]">
                            <div className="space-y-3">
                              <div>
                                <p className="text-xs uppercase tracking-wide text-[#6c757d]">Set Detail</p>
                                <h4 className="text-lg font-semibold text-[#1a1a1a] mt-1">{selectedUniformSet.setName}</h4>
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-sm">
                                <div className="rounded-lg border border-[#e0e0e0] bg-white p-3">
                                  <p className="text-xs text-[#6c757d]">Total Units</p>
                                  <p className="text-xl font-semibold text-[#1a1a1a]">{selectedUniformSet.total}</p>
                                </div>
                                <div className="rounded-lg border border-[#e0e0e0] bg-white p-3">
                                  <p className="text-xs text-[#6c757d]">Assigned</p>
                                  <p className="text-xl font-semibold text-[#7A1E1E]">{selectedUniformSet.assigned}</p>
                                </div>
                              </div>
                              <div className="rounded-lg border border-[#e0e0e0] bg-white p-3">
                                <p className="text-xs text-[#6c757d] mb-1">Property Type</p>
                                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${getPropertyTypeMeta(selectedUniformSet.propertyType).className}`}>
                                  {getPropertyTypeMeta(selectedUniformSet.propertyType).label}
                                </span>
                              </div>
                              <div className="rounded-lg border border-[#e0e0e0] bg-white p-3">
                                <p className="text-xs text-[#6c757d] mb-2">Pieces Included</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {selectedUniformSet.includedParts.map((partKey: string) => {
                                    const partMeta = partsGridConfig.find((item) => item.key === partKey);
                                    return (
                                      <span key={partKey} className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2 py-1 text-[11px] text-slate-700">
                                        {partMeta?.label || partKey}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                              <Button onClick={openAddPhysicalUniformModal} className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full sm:w-auto">
                                <Plus className="w-4 h-4 mr-2" />
                                Create Pieces, Sizes & Assignment
                              </Button>
                            </div>

                            <div className="rounded-lg border border-[#e0e0e0] bg-white overflow-hidden">
                              <div className="px-4 py-3 border-b border-[#e0e0e0] flex items-center justify-between">
                                <p className="text-sm font-semibold text-[#1a1a1a]">{selectedUniformSet.setName} Uniform List</p>
                                <span className="text-xs text-[#6c757d]">{selectedUniformSetEntries.length} entries</span>
                              </div>
                              <div className="max-h-[360px] overflow-y-auto divide-y divide-[#f1f5f9]">
                                {selectedUniformSetEntries.length === 0 ? (
                                  <p className="text-sm text-[#6c757d] p-4">No physical uniforms yet for this set.</p>
                                ) : (
                                  selectedUniformSetEntries.map((entry: any) => {
                                    const statusRaw = String(entry?.status || '').toLowerCase();
                                    const statusClass = statusRaw === 'assigned'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                      : 'bg-slate-50 text-slate-700 border border-slate-200';
                                    const assignedId = String(entry?.userId || entry?.assigned_to || entry?.assignTo || '').trim();
                                    const persistedMeta = parseUniformMeta(entry?.description);
                                    const entryParts = Array.isArray(entry?.parts)
                                      ? entry.parts
                                      : (Array.isArray(persistedMeta?.parts) ? persistedMeta?.parts : []);
                                    const assignedLabel = getAssignedScholarName(entry);
                                    const conditionRaw = String(entry?.condition || 'good').trim();
                                    const conditionLabel = conditionRaw
                                      ? `${conditionRaw.charAt(0).toUpperCase()}${conditionRaw.slice(1).toLowerCase()}`
                                      : 'Good';
                                    const piecesText = entryParts.length > 0
                                      ? entryParts
                                        .map((part: any) => {
                                          const rawLabel = String(part?.key || '').trim().replace(/_/g, ' ');
                                          const pieceLabel = rawLabel
                                            .split(' ')
                                            .filter(Boolean)
                                            .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
                                            .join(' ');
                                          return `${pieceLabel || 'Piece'}: ${String(part?.size || '-')}${part?.serialNumber ? ` (S/N ${part.serialNumber})` : ''}`;
                                        })
                                        .join(' · ')
                                      : 'Pieces: Not set';
                                    const partsText = [
                                      piecesText,
                                      `Condition: ${conditionLabel}`,
                                      `Assigned to: ${assignedLabel !== '-' ? assignedLabel : 'Not assigned'}`,
                                    ].join(' · ');

                                    return (
                                      <div
                                        key={String(entry?.id || Math.random())}
                                        className="p-4 cursor-pointer hover:bg-slate-50 transition-colors"
                                        onClick={() => {
                                          setSelectedUniform({
                                            ...entry,
                                            type: 'uniform',
                                            uniformSet: entry?.uniformSet || selectedUniformSet.setName,
                                            itemName: entry?.itemName || entry?.name || selectedUniformSet.setName,
                                            parts: entryParts,
                                          });
                                          setAssignScholarId(assignedId || '');
                                          setShowViewUniformDialog(true);
                                        }}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div>
                                            <p className="text-sm font-medium text-[#1a1a1a]">{entry?.propertyTag ? `${entry.propertyTag} · ` : ''}{entry?.itemNo ? `Item #${entry.itemNo} · ` : ''}{entry?.serialNumber || '-'}</p>
                                            <p className="text-xs text-[#6c757d] mt-1">{partsText}</p>
                                            <p className="text-[11px] text-[#7A1E1E] mt-1">Tap to view uniform details</p>
                                          </div>
                                          <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${statusClass}`}>
                                            {statusRaw === 'assigned' ? 'Assigned' : 'Available'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        <Dialog open={showAddPhysicalUniformModal} onOpenChange={setShowAddPhysicalUniformModal}>
                          <DialogContent className="max-w-[96vw] sm:max-w-[960px] max-h-[92vh] flex flex-col overflow-hidden">
                            <DialogHeader>
                              <DialogTitle>Create Pieces, Sizes & Assignment</DialogTitle>
                              <DialogDescription>
                                {selectedUniformSet ? `Create a physical item under ${selectedUniformSet.setName}.` : 'Create a physical item.'}
                              </DialogDescription>
                            </DialogHeader>

                            <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                            <div className="sticky top-0 z-10 bg-background grid grid-cols-1 md:grid-cols-2 gap-3 pb-2">
                              {!isPersonalOwnedSet && (
                                <div>
                                  <p className="text-xs font-medium text-[#6c757d] mb-1">Property Tag <span className="text-red-600">*</span></p>
                                  <Input
                                    value={physicalUniformForm.propertyTag}
                                    onChange={(e) => setPhysicalUniformForm((prev) => ({ ...prev, propertyTag: e.target.value }))}
                                    placeholder="Type property tag"
                                    className="h-10"
                                  />
                                </div>
                              )}

                              <div>
                                <p className="text-xs font-medium text-[#6c757d] mb-1">Assign To (optional)</p>
                                <Select
                                  value={physicalUniformForm.assignTo || '__none__'}
                                  onValueChange={(value) => setPhysicalUniformForm((prev) => ({ ...prev, assignTo: value === '__none__' ? '' : value }))}
                                >
                                  <SelectTrigger className="h-10 w-full">
                                    <SelectValue placeholder="Select employee" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">Unassigned</SelectItem>
                                    {scholarOptions.map((option) => (
                                      <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="rounded-lg border border-[#e0e0e0] overflow-hidden">
                              <div className="px-4 py-3 border-b bg-[#f8fafc]">
                                <p className="text-sm font-semibold text-[#1a1a1a]">Parts & Sizes</p>
                                <p className="text-xs text-[#6c757d]">Use quick toggle buttons to include each part and pick its size. Serials are generated on save and checked for conflicts.</p>
                              </div>
                              <div className="divide-y">
                                {selectedSetParts.map((part) => {
                                  const state = physicalUniformForm.parts[part.key];
                                  const enabled = Boolean(state?.enabled);
                                  const selectedSize = state?.size || part.sizes[0];
                                  return (
                                    <div key={part.key} className="p-3 md:p-4 grid grid-cols-1 md:grid-cols-[180px_1fr_200px] gap-3 items-center">
                                      <div className="flex items-center justify-between md:justify-start gap-2">
                                        <p className="text-sm font-medium text-[#1a1a1a]">{part.label}</p>
                                        <button
                                          type="button"
                                          onClick={() => setPhysicalUniformForm((prev) => ({
                                            ...prev,
                                            parts: {
                                              ...prev.parts,
                                              [part.key]: {
                                                ...prev.parts[part.key],
                                                enabled: !prev.parts[part.key]?.enabled,
                                              },
                                            },
                                          }))}
                                          className={`px-2 py-1 rounded-full text-[11px] border ${enabled ? 'bg-green-50 text-green-700 border-green-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                                        >
                                          {enabled ? 'Included' : 'Skipped'}
                                        </button>
                                      </div>

                                      <div className={`flex flex-wrap gap-2 ${enabled ? '' : 'opacity-40'}`}>
                                        {part.sizes.map((size) => (
                                          <button
                                            key={size}
                                            type="button"
                                            disabled={!enabled}
                                            onClick={() => setPhysicalUniformForm((prev) => ({
                                              ...prev,
                                              parts: {
                                                ...prev.parts,
                                                [part.key]: {
                                                  ...prev.parts[part.key],
                                                  size,
                                                },
                                              },
                                            }))}
                                            className={`min-w-[48px] px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${selectedSize === size && enabled ? 'bg-[#7A1E1E] border-[#7A1E1E] text-white' : 'bg-white border-[#d1d5db] text-[#475569] hover:border-[#7A1E1E]/40'}`}
                                          >
                                            {size}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="text-xs text-[#6c757d]">
                                        <p>Serial preview</p>
                                        <p className="font-mono text-sm font-semibold text-[#1a1a1a]">{enabled ? previewPieceSerials[part.key] || '-' : '-'}</p>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                            </div>

                            <DialogFooter className="flex-row justify-end gap-2 pt-2">
                              <Button variant="outline" onClick={() => setShowAddPhysicalUniformModal(false)}>Cancel</Button>
                              <Button
                                onClick={() => { void savePhysicalUniformDraft(); }}
                                disabled={(!isPersonalOwnedSet && !physicalUniformForm.propertyTag.trim()) || !selectedSetParts.some((part) => Boolean(physicalUniformForm.parts[part.key]?.enabled))}
                                className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                              >
                                Save Physical Uniform
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </>
                    )}
                  </div>
                )}

                {/* Instruments Tab */}
                {inventoryTab === 'instruments' && isMarchingBand && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                        <Select value={instrumentFilters.instrumentType} onValueChange={(val) => setInstrumentFilters({ ...instrumentFilters, instrumentType: val })}>
                          <SelectTrigger className="w-full sm:w-[160px] text-xs sm:text-sm">
                            <SelectValue placeholder="Instrument Type" />
                          </SelectTrigger>
                          <SelectContent>
                            {instrumentTypes.map(type => (
                              <SelectItem key={type} value={type}>
                                {type === 'all' ? 'All Instruments' : type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select value={instrumentFilters.condition} onValueChange={(val) => setInstrumentFilters({ ...instrumentFilters, condition: val })}>
                          <SelectTrigger className="w-full sm:w-[160px] text-xs sm:text-sm">
                            <SelectValue placeholder="Condition" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Conditions</SelectItem>
                            <SelectItem value="good">Good Condition</SelectItem>
                            <SelectItem value="bad">Bad Condition</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select value={instrumentFilters.propertyType} onValueChange={(val) => setInstrumentFilters({ ...instrumentFilters, propertyType: val })}>
                          <SelectTrigger className="w-full sm:w-[160px] text-xs sm:text-sm">
                            <SelectValue placeholder="Property Type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Properties</SelectItem>
                            <SelectItem value="unc-property">UNC Property</SelectItem>
                            <SelectItem value="own-property">Own Property</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select value={instrumentFilters.status} onValueChange={(val) => setInstrumentFilters({ ...instrumentFilters, status: val })}>
                          <SelectTrigger className="w-full sm:w-[160px] text-xs sm:text-sm">
                            <SelectValue placeholder="Status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Status</SelectItem>
                            <SelectItem value="assigned">Assigned</SelectItem>
                            <SelectItem value="available">Available</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select value={instrumentFilters.serialType} onValueChange={(val) => setInstrumentFilters({ ...instrumentFilters, serialType: val })}>
                          <SelectTrigger className="w-full sm:w-[160px] text-xs sm:text-sm">
                            <SelectValue placeholder="Serial No." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Serial Types</SelectItem>
                            <SelectItem value="with">With Serial No.</SelectItem>
                            <SelectItem value="without">Without Serial No.</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        onClick={() => setShowAssignInstrumentDialog(true)}
                        className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full sm:w-auto"
                      >
                        Add New Instrument
                      </Button>
                    </div>
                    {filteredInstruments.length === 0 ? (
                      <p className="text-center text-[#6c757d] py-8 text-sm">No instruments found matching the selected filters</p>
                    ) : (
                      <>
                        {/* Mobile cards */}
                        <div className="md:hidden space-y-2 overflow-y-auto max-h-[640px]">
                          {filteredInstruments.map(instrument => (
                            <div key={instrument.id} className="p-3 border border-[#e0e0e0] rounded-lg cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors"
                              onClick={() => { setSelectedInstrument(instrument); if (instrument.status === 'assigned') { setAssignScholarId(getAssignedScholarId(instrument)); } else { setAssignScholarId(''); } setShowViewInstrumentDialog(true); }}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm text-[#1a1a1a] truncate">{instrument.propertyTag || instrument.serialNumber}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <Badge className={toConditionLabel(instrument.condition) === 'Good' ? 'bg-[rgb(22,163,74)] text-white text-[10px]' : 'bg-[rgb(192,59,59)] text-white text-[10px]'}>{toConditionLabel(instrument.condition)}</Badge>
                                  {instrument.status === 'assigned' ? <Badge className="bg-[rgb(0,71,181)] text-white text-[10px]">Assigned</Badge> : <Badge variant="outline" className="border-[#6c757d] text-[#6c757d] text-[10px]">Available</Badge>}
                                  <ChevronRight className="w-4 h-4 text-[#6c757d]" />
                                </div>
                              </div>
                              <p className="text-xs text-[#6c757d] mt-1">{instrument.itemNo ? `Item #${instrument.itemNo} · ` : ''}{instrument.instrumentType || '-'} · {instrument.itemName || instrument.name || '-'}{instrument.status === 'assigned' ? ` · ${getAssignedScholarName(instrument)}` : ''}</p>
                            </div>
                          ))}
                        </div>
                        {/* Desktop table */}
                        <div className="hidden md:block">
                          <Table className="min-w-max" containerClassName="h-[500px] overflow-y-auto">
                            <TableHeader className="sticky top-0 bg-white z-10">
                              <TableRow>
                                <TableHead>Property Tag</TableHead>
                                <TableHead>Item No.</TableHead>
                                <TableHead>Serial Number</TableHead>
                                <TableHead>Instrument Type</TableHead>
                                <TableHead>Brand/Model</TableHead>
                                <TableHead>Condition</TableHead>
                                <TableHead>Property Type</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Assigned To</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {filteredInstruments.map(instrument => (
                                <TableRow key={instrument.id} className="cursor-pointer hover:bg-gray-50"
                                  onClick={() => { setSelectedInstrument(instrument); if (instrument.status === 'assigned') { setAssignScholarId(getAssignedScholarId(instrument)); } else { setAssignScholarId(''); } setShowViewInstrumentDialog(true); }}>
                                  <TableCell className="text-sm">{instrument.propertyTag || '-'}</TableCell>
                                  <TableCell className="text-sm">{instrument.itemNo ?? '-'}</TableCell>
                                  <TableCell className="text-sm">{instrument.serialNumber || '-'}</TableCell>
                                  <TableCell>{instrument.instrumentType}</TableCell>
                                  <TableCell>{instrument.itemName || instrument.name || '-'}</TableCell>
                                  <TableCell><Badge className={toConditionLabel(instrument.condition) === 'Good' ? 'bg-[rgb(22,163,74)] text-white' : 'bg-[rgb(192,59,59)] text-white'}>{toConditionLabel(instrument.condition)}</Badge></TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap gap-1">
                                      {instrument.propertyType === 'unc-property' ? <Badge variant="outline" className="border-[#7A1E1E] text-[#7A1E1E]">UNC Property</Badge> : <Badge variant="secondary" className="bg-gray-100 text-[#6c757d] border border-gray-300">Own Property</Badge>}
                                      {instrument.isPersonalOwned && <Badge variant="outline" className="border-[#6c757d] text-[#6c757d]">Personal owned</Badge>}
                                    </div>
                                  </TableCell>
                                  <TableCell>{instrument.status === 'assigned' ? <Badge className="bg-[rgb(0,71,181)] text-white">Assigned</Badge> : <Badge variant="outline" className="border-[#6c757d] text-[#6c757d]">Available</Badge>}</TableCell>
                                  <TableCell>{getAssignedScholarName(instrument)}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {inventoryTab === 'accessories' && isMajorettes && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <Select
                        value={accessoryFilters.accessoryType}
                        onValueChange={(accessoryType) => setAccessoryFilters({ ...accessoryFilters, accessoryType })}
                      >
                        <SelectTrigger className="w-full sm:w-[220px]">
                          <SelectValue placeholder="Accessory Type" />
                        </SelectTrigger>
                        <SelectContent>
                          {accessoryTypes.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type === 'all' ? 'All Accessories' : type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        onClick={() => setShowAssignAccessoryDialog(true)}
                        className="w-full bg-[#7A1E1E] hover:bg-[#6A1919] sm:w-auto"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        Add Accessory
                      </Button>
                    </div>
                    {filteredAccessories.length === 0 ? (
                      <p className="py-8 text-center text-sm text-[#6c757d]">No accessories found.</p>
                    ) : (
                      <div className="max-h-[55vh] overflow-auto rounded-lg border">
                        <Table className="min-w-[620px]">
                          <TableHeader>
                            <TableRow>
                              <TableHead>Accessory</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Quantity</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Assigned To</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredAccessories.map((accessory) => (
                              <TableRow
                                key={accessory.id}
                                className="cursor-pointer hover:bg-gray-50"
                                onClick={() => {
                                  setSelectedAccessory(accessory);
                                  setAssignScholarId(String(accessory.userId || accessory.assigned_to || ''));
                                  setShowViewAccessoryDialog(true);
                                }}
                              >
                                <TableCell className="font-medium">{accessory.itemName || accessory.name || 'Accessory'}</TableCell>
                                <TableCell>{accessory.accessoryType || '—'}</TableCell>
                                <TableCell>{accessory.quantity ?? 0}</TableCell>
                                <TableCell>
                                  {String(accessory.status || '').toLowerCase() === 'assigned'
                                    ? <Badge className="bg-[rgb(0,71,181)] text-white">Assigned</Badge>
                                    : <Badge variant="outline">Available</Badge>}
                                </TableCell>
                                <TableCell>{getAssignedScholarName(accessory)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                )}


              </CardContent>
            </Card>
            )}
          </TabsContent>
  );
}
