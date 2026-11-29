import { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { SearchField, FilterSelect } from './ui/search-filter';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Tabs, TabsContent } from './ui/tabs';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import {
  FileText,
  Download,
  GraduationCap,
  ClipboardCheck,
  ChevronRight,
  FileSignature
} from './ui/icons';
import { User as UserType } from '../App';
import { getTalentGroupColor, getTalentGroupName } from './ui/unc-colors';
import engagementService from '../services/engagementService';
import documentService from '../services/documentService';
import academicRecordService, { type AcademicRecord } from '../services/academicRecordService';
import { api } from '../services/api';
import { ScholarshipContractDocument } from './ScholarshipContractDocument';
import type { ScholarshipContract } from './ScholarshipContractsPanel';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';

interface DocumentsDashboardProps {
  user: UserType;
  onLogout: () => void;
  onNavigateBack: () => void;
  contentOnly?: boolean;
  restrictToGroup?: string;
  showExcuseAttachments?: boolean;
}

interface Document {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: string;
  category: 'renewal-document' | 'scholarship-contract' | 'engagement-attachment' | 'excuse-attachment' | 'other-document';
  talentGroup: string;
  relatedTo: string;
  uploadedBy: string;
  uploadedDate: Date;
  description: string;
  tags: string[];
  status?: 'pending' | 'approved' | 'rejected' | 'completed';
  fileUrl?: string;
  documentId?: number;
  excuseId?: number;
  engagementId?: number;
  engagementAttachmentIndex?: number;
  fileAvailable?: boolean;
  academicRecord?: Pick<AcademicRecord, 'semester' | 'year' | 'gpa' | 'grades'>;
  scholarshipContract?: ScholarshipContract;
}

// A contract is complete once the SSFGO approval has collected every signature.
const isFullySignedContract = (contract: ScholarshipContract) => contract.status === 'completed'
  && Boolean(contract.signature_path && contract.director_signature_path
    && contract.endorser_signature_path && contract.approver_signature_path);

const responseErrorMessage = (error: unknown, fallback: string) => (
  isAxiosError(error) && typeof error.response?.data?.message === 'string'
    ? error.response.data.message
    : fallback
);

export function DocumentsDashboard({ user, contentOnly, restrictToGroup, showExcuseAttachments = false }: DocumentsDashboardProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [showPreviewDialog, setShowPreviewDialog] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('renewal-document');
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState<{
    title: string;
    category: 'scholarship-contract' | 'event-request' | 'event-approval' | 'performance-report' | 'scholar-records';
    relatedTo: string;
    description: string;
  }>({
    title: '',
    category: 'scholar-records',
    relatedTo: '',
    description: '',
  });

  const [baseDocuments, setBaseDocuments] = useState<Document[]>([]);
  const [engagementDocuments, setEngagementDocuments] = useState<Document[]>([]);
  const [excuseDocuments, setExcuseDocuments] = useState<Document[]>([]);
  const [engagementDocsLoaded, setEngagementDocsLoaded] = useState(false);
  const [excuseDocsLoaded, setExcuseDocsLoaded] = useState(false);
  const [isBaseLoading, setIsBaseLoading] = useState(true);
  const documents = [...baseDocuments, ...engagementDocuments, ...excuseDocuments];
  const formatBytes = (bytes?: number | null) => {
    if (!bytes || !Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const toDocName = (raw: any, fallback: string) => {
    const source = String(raw || fallback).trim();
    if (!source) return fallback;
    const part = source.split('/').pop();
    return (part && part.trim()) || fallback;
  };

  const loadBaseDocuments = async () => {
    setIsBaseLoading(true);
    try {
      const [apiDocuments, academicRecords, scholarshipContracts] = await Promise.all([
        documentService.getDocuments().catch((error: unknown) => {
          toast.error(responseErrorMessage(error, 'Failed to load uploaded documents.'));
          return [];
        }),
        academicRecordService.list().catch((error: unknown) => {
          toast.error(responseErrorMessage(error, 'Could not load official grade records.'));
          return [];
        }),
        api.get<{ data: ScholarshipContract[] }>('scholarship/contracts')
          .then((response) => response.data.data)
          .catch((error: unknown) => {
            toast.error(responseErrorMessage(error, 'Failed to load scholarship contracts.'));
            return [];
          }),
      ]);

      const registrarGradeRecords: Document[] = (academicRecords || []).map((record: AcademicRecord) => {
        const owner = record.user?.name || `Scholar #${record.user_id}`;
        const talentGroup = String(record.user?.talent_group || restrictToGroup || '');
        const subjectGrades = Object.entries(record.grades || {})
          .map(([subject, grade]) => `${subject}: ${grade}`)
          .join(' · ');

        return {
          id: `grade-record-${record.id}`,
          fileName: `${record.semester} ${record.year} Grade Record`,
          fileType: 'academic-record',
          fileSize: '',
          category: 'renewal-document' as const,
          talentGroup,
          relatedTo: owner,
          uploadedBy: record.importer?.name || 'Official / Admin',
          uploadedDate: new Date(record.updated_at || record.created_at),
          description: `GPA: ${record.gpa == null ? '—' : Number(record.gpa).toFixed(2)}${subjectGrades ? ` · ${subjectGrades}` : ''}`,
          tags: ['renewal', 'official grades', record.semester, String(record.year)],
          status: 'completed',
          academicRecord: {
            semester: record.semester,
            year: record.year,
            gpa: record.gpa,
            grades: record.grades || {},
          },
        };
      });

      const uploadedDocuments: Document[] = apiDocuments.flatMap((document) => {
        const category = document.category === 'event-request'
            ? 'engagement-attachment'
            : document.category === 'event-approval'
              ? 'excuse-attachment'
              : document.category === 'scholarship-contract'
                ? 'scholarship-contract'
                : 'other-document';

        return [{
          id: `uploaded-${document.id}`,
          documentId: document.id,
          fileName: document.file_name || document.title,
          fileType: document.file_type || 'application/octet-stream',
          fileSize: document.file_size || '',
          category,
          talentGroup: document.talent_group || '',
          relatedTo: document.related_to || document.title,
          uploadedBy: document.uploaded_by || 'Unknown uploader',
          uploadedDate: new Date(document.created_at),
          description: document.description || '',
          tags: document.tags || [],
          status: document.status,
        }];
      });

      const signedContractDocs: Document[] = (scholarshipContracts || [])
        .filter(isFullySignedContract)
        .map((contract) => ({
          id: `contract-${contract.id}`,
          fileName: `Scholarship Contract - ${contract.semester} ${contract.year}`,
          fileType: 'scholarship-contract',
          fileSize: '',
          category: 'scholarship-contract' as const,
          talentGroup: String(contract.user?.talent_group || restrictToGroup || ''),
          relatedTo: contract.user?.name || `Scholar #${contract.user_id}`,
          uploadedBy: contract.approver?.name || 'SSFGO',
          uploadedDate: new Date(contract.approved_at || contract.signed_at || Date.now()),
          description: `Fully signed scholarship form${contract.scholarship_percentage == null ? '' : ` · ${contract.scholarship_percentage}% scholarship`}`,
          tags: ['scholarship', 'contract', 'completed', contract.semester, String(contract.year)],
          status: 'completed' as const,
          scholarshipContract: contract,
        }));

      setBaseDocuments([
        ...uploadedDocuments,
        ...registrarGradeRecords,
        ...signedContractDocs,
      ]);
      setEngagementDocuments([]);
      setExcuseDocuments([]);
      setEngagementDocsLoaded(false);
      setExcuseDocsLoaded(false);
    } catch {
      toast.error('Failed to load document dashboard data');
    } finally {
      setIsBaseLoading(false);
    }
  };

  const loadEngagementAttachmentDocuments = async () => {
    try {
      const engagementRows = await engagementService.getEngagements();
      const engagementAttachmentDocs: Document[] = (engagementRows || []).flatMap((engagement: any) => {
        const files = Array.isArray(engagement?.attachments) ? engagement.attachments : [];
        return files.filter((attachment: any) => attachment?.available !== false).map((attachment: any, index: number) => {
          const rawPath = attachment?.url || attachment?.path || attachment?.name;
          return {
            id: `eng-${engagement?.id}-${index}`,
            fileName: toDocName(attachment?.name || rawPath, `Engagement Attachment ${index + 1}`),
            fileType: String(attachment?.type || 'application/octet-stream'),
            fileSize: formatBytes(Number(attachment?.size || 0)),
            category: 'engagement-attachment' as const,
            talentGroup: Array.isArray(engagement?.talent_groups)
              ? String(engagement.talent_groups[0] || restrictToGroup || '')
              : String(restrictToGroup || ''),
            relatedTo: engagement?.event_name || 'Engagement',
            uploadedBy: engagement?.created_by || 'Admin/Director',
            uploadedDate: new Date(engagement?.created_at || engagement?.date || Date.now()),
            description: 'Attachment from engagement/rehearsal request',
            tags: ['engagement', 'attachments'],
            status: 'completed',
            engagementId: Number(engagement?.id),
            engagementAttachmentIndex: Number(attachment?.attachment_index ?? index),
            fileAvailable: attachment?.available !== false,
          };
        });
      });
      setEngagementDocuments(engagementAttachmentDocs);
      setEngagementDocsLoaded(true);
    } catch (error: unknown) {
      toast.error(responseErrorMessage(error, 'Failed to load engagement attachments.'));
    }
  };

  const loadExcuseAttachmentDocuments = async () => {
    if (!showExcuseAttachments) return;
    try {
      const excuseAttachments = await engagementService.getExcuseAttachments();
      const excuseAttachmentDocs: Document[] = (excuseAttachments || [])
        .filter((excuse: any) => Boolean(excuse?.attachment_path || excuse?.attachment_name)
          && excuse?.attachment_available !== false)
        .map((excuse: any) => ({
          id: `excuse-${String(excuse?.id ?? Math.random())}`,
          fileName: toDocName(excuse?.attachment_name || excuse?.attachment_path, 'Excuse Attachment'),
          fileType: String(excuse?.attachment_mime || 'application/octet-stream'),
          fileSize: formatBytes(Number(excuse?.attachment_size || 0)),
          category: 'excuse-attachment' as const,
          excuseId: Number(excuse?.id),
          talentGroup: String(excuse?.engagement?.talent_groups?.[0] || restrictToGroup || ''),
          relatedTo: excuse?.engagement?.event_name || 'Engagement Excuse',
          uploadedBy: excuse?.user?.name || `Scholar #${excuse?.user_id || ''}`,
          uploadedDate: new Date(excuse?.submitted_at || Date.now()),
          description: excuse?.reason || 'Excuse attachment submitted by scholar',
          tags: ['excuse', 'scholar', 'engagement'],
          status: excuse?.status || 'pending',
          fileAvailable: excuse?.attachment_available !== false,
        }));
      setExcuseDocuments(excuseAttachmentDocs);
      setExcuseDocsLoaded(true);
    } catch (error: unknown) {
      toast.error(responseErrorMessage(error, 'Failed to load excuse attachments.'));
    }
  };

  useEffect(() => { void loadBaseDocuments(); }, [showExcuseAttachments]);

  useEffect(() => {
    if (activeTab === 'engagement-attachment' && !engagementDocsLoaded) {
      void loadEngagementAttachmentDocuments();
    }
    if (activeTab === 'excuse-attachment' && showExcuseAttachments && !excuseDocsLoaded) {
      void loadExcuseAttachmentDocuments();
    }
  }, [activeTab, engagementDocsLoaded, excuseDocsLoaded, showExcuseAttachments]);

  const categories = [
    { value: 'renewal-document', label: 'Official Grade Records', icon: GraduationCap, description: 'Official grade records imported by SSFGO for scholars in your talent group.' },
    { value: 'scholarship-contract', label: 'Scholarship Contracts', icon: FileSignature, description: 'Scholarship contracts for scholars in your talent group.' },
    { value: 'engagement-attachment', label: 'Engagement Attachments', icon: ClipboardCheck, description: 'Files attached to engagements and rehearsals.' },
    { value: 'excuse-attachment', label: 'Excuse Attachments', icon: FileText, description: 'Supporting documents submitted with excuse requests.' },
    { value: 'other-document', label: 'Other Documents', icon: FileText, description: 'Other documents uploaded for your talent group.' },
  ];
  const activeCategory = categories.find((category) => category.value === activeTab);

  const talentGroups = [
    { value: 'marching-band', label: 'Marching Band' },
    { value: 'majorettes', label: 'Majorettes' },
    { value: 'glee-club', label: 'Glee Club' },
    { value: 'dance-club', label: 'Dance Club' },
  ];

  const getFilteredDocuments = (category?: string) => {
    let filtered = documents;

    if (restrictToGroup) {
      filtered = filtered.filter(doc => doc.talentGroup === restrictToGroup);
    }

    if (category && category !== 'all') {
      filtered = filtered.filter(doc => doc.category === category);
    }

    filtered = filtered.filter(doc => {
      const matchesSearch = doc.fileName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           doc.relatedTo.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           doc.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           doc.tags.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesGroup = groupFilter === 'all' || doc.talentGroup === groupFilter;
      
      return matchesSearch && matchesGroup;
    });

    return filtered;
  };

  const handleDownloadDocument = async (doc: Document) => {
    if (selectedDocument?.id === doc.id && previewBlobUrl) {
      const link = window.document.createElement('a');
      link.href = previewBlobUrl;
      link.download = doc.fileName || 'document';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      window.document.body.appendChild(link);
      link.click();
      window.document.body.removeChild(link);
      toast.success(`Opening ${doc.fileName}...`);
      return;
    }

    if (doc.documentId || doc.excuseId || (doc.engagementId && doc.engagementAttachmentIndex !== undefined)) {
      try {
        let blob: Blob;
        if (doc.documentId) {
          blob = await documentService.downloadDocument(doc.documentId);
        } else if (doc.excuseId) {
          blob = await engagementService.downloadExcuseAttachment(doc.excuseId);
        } else if (doc.engagementId && doc.engagementAttachmentIndex !== undefined) {
          blob = await engagementService.downloadAttachment(doc.engagementId, doc.engagementAttachmentIndex);
        } else {
          return;
        }
        const downloadUrl = URL.createObjectURL(blob);
        const link = window.document.createElement('a');
        link.href = downloadUrl;
        link.download = doc.fileName || 'document';
        window.document.body.appendChild(link);
        link.click();
        window.document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        toast.success(`Downloaded ${doc.fileName}.`);
      } catch {
        toast.error('Unable to download this document.');
      }
      return;
    }

    const downloadUrl = resolveDocumentUrl(doc);
    if (!downloadUrl) {
      toast.error('No file is attached to this document record.');
      return;
    }

    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    toast.success(`Opening ${doc.fileName}...`);
  };

  const resolveDocumentUrl = (doc: Document): string | null => {
    if (doc.documentId) return null;
    if (!doc.fileUrl) return null;

    const backendBase = import.meta.env.VITE_BACKEND_URL || 'http://127.0.0.1:8000';
    const raw = String(doc.fileUrl).trim();
    if (!raw) return null;
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;

    const normalizedPath = raw.replace(/^\/+/, '');
    const storagePath = normalizedPath.startsWith('storage/') ? normalizedPath : `storage/${normalizedPath}`;
    return `${backendBase}/${storagePath}`;
  };

  const getPreviewKind = (doc: Document): 'image' | 'pdf' | 'none' => {
    const fileType = String(doc.fileType || '').toLowerCase();
    const name = String(doc.fileName || '').toLowerCase();
    const url = String(doc.fileUrl || '').toLowerCase();

    if (fileType.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(name) || /\.(png|jpe?g|gif|webp)$/i.test(url)) {
      return 'image';
    }

    if (fileType.includes('pdf') || name.endsWith('.pdf') || url.endsWith('.pdf')) {
      return 'pdf';
    }

    return 'none';
  };

  const clearPreviewState = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setPreviewError(null);
    setIsPreviewLoading(false);
  };

  const loadPreviewBlob = async (doc: Document) => {
    clearPreviewState();

    if (doc.scholarshipContract) return;

    if (doc.fileAvailable === false) {
      setPreviewError('The attachment record has no stored file. Ask the requester to re-upload it.');
      return;
    }

    const fileUrl = resolveDocumentUrl(doc);
    if (!fileUrl && !doc.documentId && !doc.excuseId
      && !(doc.engagementId && doc.engagementAttachmentIndex !== undefined)) return;

    setIsPreviewLoading(true);
    try {
      const blob = doc.documentId
        ? await documentService.downloadDocument(doc.documentId)
        : doc.excuseId
          ? await engagementService.downloadExcuseAttachment(doc.excuseId)
          : doc.engagementId && doc.engagementAttachmentIndex !== undefined
            ? await engagementService.downloadAttachment(doc.engagementId, doc.engagementAttachmentIndex)
            : await fetch(fileUrl!, { credentials: 'include' }).then((response) => {
            if (!response.ok) throw new Error(`HTTP_${response.status}`);
            return response.blob();
          });
      const blobUrl = URL.createObjectURL(blob);
      setPreviewBlobUrl(blobUrl);
    } catch (error: unknown) {
      if ((isAxiosError(error) && error.response?.status === 403)
        || (error instanceof Error && error.message.includes('HTTP_403'))) {
        setPreviewError('You do not have permission to preview this file (403).');
      } else {
        setPreviewError('Unable to load file preview. You can still use Download.');
      }
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    const cat = categories.find(c => c.value === category);
    return cat ? <cat.icon className="h-4 w-4" /> : <FileText className="h-4 w-4" />;
  };

  const getCategoryBadgeColor = (category: string) => {
    switch (category) {
      case 'renewal-document':
        return 'bg-[#eef7ff] text-[#0f4c81]';
      case 'scholarship-contract':
        return 'bg-[#f3e8ff] text-[#6b21a8]';
      case 'engagement-attachment':
        return 'bg-[#eaf8f0] text-[#0f6b3c]';
      case 'excuse-attachment':
        return 'bg-[#fff7e8] text-[#8a4b00]';
      case 'other-document':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatCategoryLabel = (category: string) => {
    return categories.find(cat => cat.value === category)?.label || category;
  };

  const restrictedDocs = restrictToGroup ? documents.filter(d => d.talentGroup === restrictToGroup) : documents;
  const renewalDocuments = restrictedDocs.filter(d => d.category === 'renewal-document').length;
  const scholarshipContracts = restrictedDocs.filter(d => d.category === 'scholarship-contract').length;
  const engagementAttachments = restrictedDocs.filter(d => d.category === 'engagement-attachment').length;
  const excuseAttachments = restrictedDocs.filter(d => d.category === 'excuse-attachment').length;

  const openDocPreview = (doc: Document) => {
    setSelectedDocument(doc);
    setShowPreviewDialog(true);
    void loadPreviewBlob(doc);
  };

  const categoryFromActiveTab = (tab: string): 'scholarship-contract' | 'event-request' | 'event-approval' | 'performance-report' | 'scholar-records' => {
    if (tab === 'renewal-document') return 'scholar-records';
    if (tab === 'scholarship-contract') return 'scholarship-contract';
    if (tab === 'engagement-attachment') return 'event-request';
    if (tab === 'excuse-attachment') return 'event-approval';
    return 'scholar-records';
  };

  const openUploadDialog = () => {
    setUploadFile(null);
    setUploadForm({
      title: '',
      category: categoryFromActiveTab(activeTab),
      relatedTo: '',
      description: '',
    });
    setShowUploadDialog(true);
  };

  const handleUploadDocument = async () => {
    if (!uploadFile) {
      toast.error('Please select a file to upload.');
      return;
    }
    if (!uploadForm.title.trim()) {
      toast.error('Please enter a document title.');
      return;
    }

    setIsUploading(true);
    try {
      await documentService.uploadDocument(uploadFile, {
        title: uploadForm.title.trim(),
        category: uploadForm.category,
        talent_group: restrictToGroup || user?.talentGroup || null,
        related_to: uploadForm.relatedTo.trim() || null,
        description: uploadForm.description.trim() || null,
        status: 'pending',
      });
      toast.success('Document uploaded successfully.');
      setShowUploadDialog(false);
      await loadBaseDocuments();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload document.');
    } finally {
      setIsUploading(false);
    }
  };

  const renderDocumentTable = (docs: Document[]) => {
    if (docs.length === 0) {
      return (
        <div className="text-center py-12">
          <FileText className="h-12 w-12 text-[#6c757d] mx-auto mb-4" />
          <p className="text-[#6c757d]">No documents found</p>
          <p className="text-sm text-muted-foreground mt-1">Try adjusting your search or filters</p>
        </div>
      );
    }

    return (
      <>
        {/* Mobile: tappable card list */}
        <div className="md:hidden space-y-2 overflow-y-auto max-h-[640px]">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="p-3 border border-[#e0e0e0] rounded-lg cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors"
              onClick={() => openDocPreview(doc)}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <FileText className="h-4 w-4 text-[#6c757d] shrink-0" />
                  <span className="text-sm text-[#1a1a1a] truncate">{doc.fileName}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {doc.fileAvailable === false && <Badge variant="destructive">File missing</Badge>}
                  <ChevronRight className="w-4 h-4 text-[#6c757d]" />
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-2 flex-wrap pl-6">
                {!restrictToGroup && (
                  <Badge className="text-white text-[10px]" style={{ backgroundColor: getTalentGroupColor(doc.talentGroup) }}>
                    {getTalentGroupName(doc.talentGroup)}
                  </Badge>
                )}
                <span className="text-xs text-[#6c757d]">
                  {doc.uploadedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop: clickable table rows */}
        <div className="hidden md:block max-h-[420px] overflow-auto w-full">
          <Table className="min-w-max">
            <TableHeader>
              <TableRow>
                <TableHead>File Name</TableHead>
                {!restrictToGroup && <TableHead>Talent Group</TableHead>}
                <TableHead>Related To</TableHead>
                <TableHead>Uploaded By</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((doc) => (
                <TableRow key={doc.id} className="cursor-pointer hover:bg-gray-50" onClick={() => openDocPreview(doc)}>
                  <TableCell>
                    <div className="flex items-center space-x-2">
                      <FileText className="h-4 w-4 text-[#6c757d]" />
                      <span className="text-sm">{doc.fileName}</span>
                      {doc.fileAvailable === false && <Badge variant="destructive">File missing</Badge>}
                    </div>
                  </TableCell>
                  {!restrictToGroup && (
                    <TableCell>
                      <Badge className="text-white" style={{ backgroundColor: getTalentGroupColor(doc.talentGroup) }}>
                        {getTalentGroupName(doc.talentGroup)}
                      </Badge>
                    </TableCell>
                  )}
                  <TableCell className="text-sm">{doc.relatedTo}</TableCell>
                  <TableCell className="text-sm">{doc.uploadedBy}</TableCell>
                  <TableCell className="text-sm">
                    {doc.uploadedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    );
  };

  const renderGradeRecordTable = (docs: Document[]) => {
    const records = docs.filter((doc) => doc.academicRecord);
    if (records.length === 0) {
      return (
        <div className="text-center py-12">
          <GraduationCap className="h-12 w-12 text-[#6c757d] mx-auto mb-4" />
          <p className="text-[#1a1a1a]">No official grade records found</p>
          <p className="text-sm text-muted-foreground mt-1">
            Import the grades CSV from the SSFGO dashboard to show GWA and subject grades here.
          </p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
        <Table className="min-w-[1000px]">
          <TableHeader>
            <TableRow>
              <TableHead>Scholar</TableHead>
              <TableHead>Talent group</TableHead>
              <TableHead>Term</TableHead>
              <TableHead>GPA</TableHead>
              <TableHead>Subject grades</TableHead>
              <TableHead>Imported by</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((doc) => (
              <TableRow key={doc.id} className="cursor-pointer hover:bg-gray-50" onClick={() => openDocPreview(doc)}>
                <TableCell>{doc.relatedTo}</TableCell>
                <TableCell>{talentGroups.find((group) => group.value === doc.talentGroup)?.label || doc.talentGroup || '—'}</TableCell>
                <TableCell>{doc.academicRecord?.semester} {doc.academicRecord?.year}</TableCell>
                <TableCell>{doc.academicRecord?.gpa == null ? '—' : Number(doc.academicRecord.gpa).toFixed(2)}</TableCell>
                <TableCell className="whitespace-normal">
                  {Object.entries(doc.academicRecord?.grades || {})
                    .map(([subject, grade]) => `${subject}: ${grade}`)
                    .join(' · ') || '—'}
                </TableCell>
                <TableCell>{doc.uploadedBy}</TableCell>
                <TableCell>
                  {doc.uploadedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  };

  useEffect(() => {
    if (!showPreviewDialog) {
      clearPreviewState();
      setSelectedDocument(null);
    }
  }, [showPreviewDialog]);

  if (contentOnly) {
    return (
      <div className="space-y-4">
        {/* Quick Stats */}
        <div
          className={`grid grid-cols-1 gap-4 w-full ${showExcuseAttachments ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}
        >
          <DashboardQuickStatCard
            label="Official Grade Records"
            value={renewalDocuments}
            onClick={() => setActiveTab('renewal-document')}
          />

          <DashboardQuickStatCard
            label="Scholarship Contracts"
            value={scholarshipContracts}
            onClick={() => setActiveTab('scholarship-contract')}
          />

          <DashboardQuickStatCard
            label="Engagement Attachments"
            value={engagementAttachments}
            onClick={() => setActiveTab('engagement-attachment')}
          />

          {showExcuseAttachments && <DashboardQuickStatCard
            label="Excuse Attachments"
            value={excuseAttachments}
            onClick={() => setActiveTab('excuse-attachment')}
          />}
        </div>

        {/* Documents Tabs */}
        <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex overflow-x-auto scrollbar-hide gap-2 pb-1 lg:flex-1">
            <Button
              variant={activeTab === 'renewal-document' ? 'default' : 'outline'}
              onClick={() => setActiveTab('renewal-document')}
              className={`shrink-0 whitespace-nowrap ${activeTab === 'renewal-document' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <GraduationCap className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Official Grade Records</span>
            </Button>
            <Button
              variant={activeTab === 'scholarship-contract' ? 'default' : 'outline'}
              onClick={() => setActiveTab('scholarship-contract')}
              className={`shrink-0 whitespace-nowrap ${activeTab === 'scholarship-contract' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <FileSignature className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Scholarship Contracts</span>
            </Button>
            <Button
              variant={activeTab === 'engagement-attachment' ? 'default' : 'outline'}
              onClick={() => setActiveTab('engagement-attachment')}
              className={`shrink-0 whitespace-nowrap ${activeTab === 'engagement-attachment' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <ClipboardCheck className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Engagement Attachments</span>
            </Button>
            {showExcuseAttachments && <Button
              variant={activeTab === 'excuse-attachment' ? 'default' : 'outline'}
              onClick={() => setActiveTab('excuse-attachment')}
              className={`shrink-0 whitespace-nowrap ${activeTab === 'excuse-attachment' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <FileText className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Excuse Attachments</span>
            </Button>}
            <Button
              variant={activeTab === 'other-document' ? 'default' : 'outline'}
              onClick={() => setActiveTab('other-document')}
              className={`shrink-0 whitespace-nowrap ${activeTab === 'other-document' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <FileText className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Other Documents</span>
            </Button>
          </div>

          {activeTab !== 'renewal-document' && <div className="flex justify-end lg:pl-6 lg:ml-4">
            <Button
              variant="default"
              onClick={openUploadDialog}
              className="shrink-0 whitespace-nowrap bg-[#7A1E1E] text-white hover:bg-[#6A1919]"
            >
              <FileText className="w-4 h-4 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">Upload Document</span>
              <span className="sm:hidden">Upload</span>
            </Button>
          </div>}
        </div>

        <Card className="bg-white border-[#E0E0E0] border-[0.8px] shadow-[0px_2px_8px_0px_rgba(0,0,0,0.08)] rounded-[12px]">
          <CardContent className="pt-6">
            {isBaseLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-10 rounded-lg bg-[#F1F5F9]" />
                <div className="h-14 rounded-lg bg-[#F8FAFC]" />
                <div className="h-80 rounded-lg bg-[#F8FAFC]" />
              </div>
            ) : (
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              {activeCategory && (
                <div className="mb-4">
                  <h3 className="flex items-center gap-2 text-base font-bold text-black">
                    <activeCategory.icon className="h-5 w-5" aria-hidden="true" />
                    {activeCategory.label}
                  </h3>
                  <p className="mt-1 text-sm text-[#64748B]">{activeCategory.description}</p>
                </div>
              )}

              {/* Official Grade Records Tab */}
              <TabsContent value="renewal-document" className="space-y-4 min-h-[600px]">
                <div className="flex flex-col sm:flex-row gap-4">
                  <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search documents..." />
                  {!restrictToGroup && (
                    <FilterSelect id="renewal-document-group-filter" label="Filter by Group:" value={groupFilter} onChange={setGroupFilter} options={[{ value: 'all', label: 'All Groups' }, ...talentGroups]} />
                  )}
                </div>
                {renderGradeRecordTable(getFilteredDocuments('renewal-document'))}
              </TabsContent>

              <TabsContent value="scholarship-contract" className="space-y-4 min-h-[600px]">
                <div className="flex flex-col sm:flex-row gap-4">
                  <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search scholarship contracts..." />
                  {!restrictToGroup && (
                    <FilterSelect id="scholarship-contract-group-filter" label="Filter by Group:" value={groupFilter} onChange={setGroupFilter} options={[{ value: 'all', label: 'All Groups' }, ...talentGroups]} />
                  )}
                </div>
                {renderDocumentTable(getFilteredDocuments('scholarship-contract'))}
              </TabsContent>

              {/* Engagement Attachments Tab */}
              <TabsContent value="engagement-attachment" className="space-y-4 min-h-[600px]">
                <div className="flex flex-col sm:flex-row gap-4">
                  <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search documents..." />
                  {!restrictToGroup && (
                    <FilterSelect id="engagement-attachment-group-filter" label="Filter by Group:" value={groupFilter} onChange={setGroupFilter} options={[{ value: 'all', label: 'All Groups' }, ...talentGroups]} />
                  )}
                </div>
                {!engagementDocsLoaded
                  ? (
                    <div className="space-y-3 animate-pulse">
                      <div className="h-10 rounded-lg bg-[#F1F5F9]" />
                      <div className="h-56 rounded-lg bg-[#F8FAFC]" />
                    </div>
                  )
                  : renderDocumentTable(getFilteredDocuments('engagement-attachment'))}
              </TabsContent>

              {/* Excuse Attachments Tab */}
              {showExcuseAttachments && <TabsContent value="excuse-attachment" className="space-y-4 min-h-[600px]">
                <div className="flex flex-col sm:flex-row gap-4">
                  <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search excuse attachments..." />
                  {!restrictToGroup && (
                    <FilterSelect id="excuse-attachment-group-filter" label="Filter by Group:" value={groupFilter} onChange={setGroupFilter} options={[{ value: 'all', label: 'All Groups' }, ...talentGroups]} />
                  )}
                </div>
                {!excuseDocsLoaded
                  ? (
                    <div className="space-y-3 animate-pulse">
                      <div className="h-10 rounded-lg bg-[#F1F5F9]" />
                      <div className="h-56 rounded-lg bg-[#F8FAFC]" />
                    </div>
                  )
                  : renderDocumentTable(getFilteredDocuments('excuse-attachment'))}
              </TabsContent>}

              <TabsContent value="other-document" className="space-y-4 min-h-[600px]">
                <div className="flex flex-col sm:flex-row gap-4">
                  <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search other documents..." />
                  {!restrictToGroup && (
                    <FilterSelect id="other-document-group-filter" label="Filter by Group:" value={groupFilter} onChange={setGroupFilter} options={[{ value: 'all', label: 'All Groups' }, ...talentGroups]} />
                  )}
                </div>
                {renderDocumentTable(getFilteredDocuments('other-document'))}
              </TabsContent>
            </Tabs>
            )}
          </CardContent>
        </Card>

        {/* Document Preview Dialog */}
        <Dialog open={showPreviewDialog} onOpenChange={setShowPreviewDialog}>
          <DialogContent className="h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-[98vw] max-w-[98vw] overflow-hidden p-3 sm:w-[96vw] sm:max-w-[96vw] sm:p-4">
            <DialogHeader className="shrink-0">
              <DialogTitle className="text-[#7A1E1E]">Document Preview</DialogTitle>
              <DialogDescription className="sr-only">
                Preview of {selectedDocument?.fileName || 'selected document'} with document details
              </DialogDescription>
            </DialogHeader>
            {selectedDocument && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                <div className="shrink-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center space-x-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#7A1E1E]/10 flex items-center justify-center shrink-0">
                        {getCategoryIcon(selectedDocument.category)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[#7A1E1E] font-semibold truncate">{selectedDocument.fileName}</h3>
                        <div className="mt-1 flex items-center gap-2 flex-wrap text-xs text-[#64748B]">
                          <span>{selectedDocument.fileSize || 'Size unavailable'}</span>
                          <span>•</span>
                          <span>{selectedDocument.uploadedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          <span>•</span>
                          <span className="truncate">{selectedDocument.uploadedBy || 'Unknown uploader'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge className={`${getCategoryBadgeColor(selectedDocument.category)} hidden sm:inline-flex`}>
                        {formatCategoryLabel(selectedDocument.category)}
                      </Badge>
                      {!selectedDocument.academicRecord && !selectedDocument.scholarshipContract && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadDocument(selectedDocument)}
                        >
                          <Download className="mr-2 h-4 w-4" />
                          Download
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                    <span>
                      <span className="font-medium text-[#475569]">Group:</span>{' '}
                      {getTalentGroupName(selectedDocument.talentGroup)}
                    </span>
                    <span className="min-w-0 max-w-full truncate">
                      <span className="font-medium text-[#475569]">Related to:</span>{' '}
                      {selectedDocument.relatedTo || '-'}
                    </span>
                    <span>
                      <span className="font-medium text-[#475569]">Status:</span>{' '}
                      <span className="capitalize">{selectedDocument.status || 'completed'}</span>
                    </span>
                  </div>
                </div>

                {selectedDocument.scholarshipContract ? (
                  <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <ScholarshipContractDocument
                      contract={selectedDocument.scholarshipContract}
                      role="director"
                      readOnly
                      onChanged={() => undefined}
                    />
                  </div>
                ) : (() => {
                  const previewUrl = previewBlobUrl || resolveDocumentUrl(selectedDocument);
                  const previewKind = getPreviewKind(selectedDocument);

                  if (isPreviewLoading) {
                    return (
                      <div className="flex min-h-[45vh] flex-1 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white p-6 text-center">
                        <p className="text-sm text-[#64748B]">Loading file preview...</p>
                      </div>
                    );
                  }

                  if (previewError) {
                    return (
                      <div className="flex min-h-[45vh] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                        <p className="text-sm text-[#B91C1C]">{previewError}</p>
                        <p className="mt-1 text-xs text-[#94A3B8]">Try Download to open the exact file.</p>
                      </div>
                    );
                  }

                  if (!previewUrl) {
                    if (selectedDocument.academicRecord) {
                      const subjectGrades = Object.entries(selectedDocument.academicRecord.grades || {});

                      return (
                        <div className="min-h-0 flex-1 space-y-4 overflow-auto rounded-xl border border-[#E2E8F0] bg-white p-4">
                          <div>
                            <p className="text-xs text-[#64748B]">Academic term</p>
                            <p className="font-semibold text-[#1E293B]">
                              {selectedDocument.academicRecord.semester} {selectedDocument.academicRecord.year}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-[#64748B]">Term GWA</p>
                            <p className="text-lg font-semibold text-[#1E293B]">
                              {selectedDocument.academicRecord.gpa == null
                                ? '—'
                                : Number(selectedDocument.academicRecord.gpa).toFixed(2)}
                            </p>
                          </div>
                          <div>
                            <p className="mb-2 text-xs text-[#64748B]">Subject grades</p>
                            {subjectGrades.length > 0 ? (
                              <div className="overflow-x-auto rounded border border-[#E2E8F0]">
                                <table className="w-full text-left text-sm">
                                  <thead className="bg-[#F8FAFC] text-xs text-[#64748B]">
                                    <tr>
                                      <th className="px-3 py-2">Subject</th>
                                      <th className="px-3 py-2">Grade</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#E2E8F0]">
                                    {subjectGrades.map(([subject, grade]) => (
                                      <tr key={subject}>
                                        <td className="px-3 py-2">{subject}</td>
                                        <td className="px-3 py-2 font-semibold">{grade}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <p className="text-sm text-[#64748B]">No subject grades were recorded.</p>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="flex min-h-[45vh] items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                        <p className="text-sm text-[#64748B]">No file URL is available for this record.</p>
                      </div>
                    );
                  }

                  if (previewKind === 'image') {
                    return (
                      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl border border-[#E2E8F0] bg-white p-2">
                        <img
                          src={previewUrl}
                          alt={selectedDocument.fileName}
                          className="h-full w-full rounded-md object-contain"
                        />
                      </div>
                    );
                  }

                  if (previewKind === 'pdf') {
                    return (
                      <div className="h-[calc(100dvh-10rem)] min-h-[480px] max-h-[calc(100dvh-8rem)] min-w-0 flex-none overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                        <iframe
                          src={`${previewUrl}#view=FitH&zoom=page-width`}
                          title={selectedDocument.fileName}
                          className="block w-full"
                          style={{
                            height: 'calc(100dvh - 10rem)',
                            minHeight: '480px',
                            maxHeight: 'calc(100dvh - 8rem)',
                          }}
                        />
                      </div>
                    );
                  }

                  return (
                    <div className="flex min-h-[45vh] items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                      <p className="text-sm text-[#64748B]">Preview is not available for this file type.</p>
                      <p className="text-xs text-[#94A3B8] mt-1">Use Download to open the exact file.</p>
                    </div>
                  );
                })()}

              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Upload Document Dialog */}
        <Dialog open={showUploadDialog} onOpenChange={setShowUploadDialog}>
          <DialogContent className="max-w-[96vw] sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Upload Document</DialogTitle>
              <DialogDescription>
                Upload a new document record to the dashboard.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#6c757d] mb-1">Document File</p>
                <Input
                  type="file"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#6c757d] mb-1">Title</p>
                <Input
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter document title"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#6c757d] mb-1">Category</p>
                <Select
                  value={uploadForm.category}
                  onValueChange={(value: 'scholarship-contract' | 'event-request' | 'event-approval' | 'performance-report' | 'scholar-records') => setUploadForm((prev) => ({ ...prev, category: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="performance-report">Performance Report</SelectItem>
                    <SelectItem value="scholar-records">Scholar Records</SelectItem>
                    <SelectItem value="scholarship-contract">Scholarship Contract</SelectItem>
                    <SelectItem value="event-request">Event Request</SelectItem>
                    <SelectItem value="event-approval">Event Approval</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <p className="text-xs font-medium text-[#6c757d] mb-1">Related To (optional)</p>
                <Input
                  value={uploadForm.relatedTo}
                  onChange={(e) => setUploadForm((prev) => ({ ...prev, relatedTo: e.target.value }))}
                  placeholder="Scholar name, event title, etc."
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#6c757d] mb-1">Description (optional)</p>
                <Input
                  value={uploadForm.description}
                  onChange={(e) => setUploadForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Short description"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1 border-t border-[#e0e0e0]">
                <Button variant="outline" onClick={() => setShowUploadDialog(false)} disabled={isUploading}>Cancel</Button>
                <Button onClick={() => { void handleUploadDocument(); }} disabled={isUploading} className="bg-[#7A1E1E] hover:bg-[#6A1919]">
                  {isUploading ? 'Uploading...' : 'Upload Document'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

      </div>
    );
  }

  // Full standalone view (not used in current setup, but keeping for completeness)
  return <div>Standalone view not implemented</div>;
}