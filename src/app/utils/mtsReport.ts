import { jsPDF } from 'jspdf';
import type { TransferDisposalRecord, TransferSlipRecord, TransferSlipReport } from '../services/productService';

const MARGIN = 12;
const ROW_LINE_HEIGHT = 4;
const FOOTER_RESERVE = 30;

interface ReportColumn<T> {
  label: string;
  width: number;
  value: (row: T) => string;
}

function orDash(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

const ISSUANCE_COLUMNS: ReportColumn<TransferSlipRecord>[] = [
  { label: 'Property tag', width: 24, value: (row) => orDash(row.property_tag) },
  { label: 'Item no.', width: 12, value: (row) => orDash(row.item_no) },
  { label: 'Reference', width: 22, value: (row) => row.reference },
  { label: 'Date issued', width: 28, value: (row) => formatDateTime(row.issued_at) },
  { label: 'Item', width: 42, value: (row) => orDash(row.item_name) },
  { label: 'Type', width: 16, value: (row) => humanize(row.type) },
  { label: 'Serial no.', width: 28, value: (row) => orDash(row.serial_number) },
  { label: 'Qty', width: 9, value: (row) => String(row.quantity) },
  { label: 'Condition', width: 20, value: (row) => humanize(row.condition) },
  { label: 'Personal owned', width: 18, value: (row) => (row.is_personal_owned ? 'Yes' : 'No') },
  { label: 'Issued to', width: 26, value: (row) => orDash(row.issued_to) },
  { label: 'Issued by', width: 20, value: (row) => orDash(row.issued_by) },
];

const DISPOSAL_STATUS_LABELS: Record<TransferDisposalRecord['status'], string> = {
  damaged: 'Marked damaged / unusable',
  for_disposal: 'Approved for disposal',
};

const DISPOSAL_COLUMNS: ReportColumn<TransferDisposalRecord>[] = [
  { label: 'Property tag', width: 24, value: (row) => orDash(row.property_tag) },
  { label: 'Item no.', width: 12, value: (row) => orDash(row.item_no) },
  { label: 'Reference', width: 22, value: (row) => row.reference },
  { label: 'Item', width: 42, value: (row) => orDash(row.item_name) },
  { label: 'Type', width: 16, value: (row) => humanize(row.type) },
  { label: 'Serial no.', width: 28, value: (row) => orDash(row.serial_number) },
  { label: 'Qty', width: 9, value: (row) => String(row.quantity) },
  { label: 'Condition', width: 20, value: (row) => humanize(row.condition) },
  {
    label: 'Reason',
    width: 40,
    value: (row) => [DISPOSAL_STATUS_LABELS[row.status] ?? null, row.reason, row.remarks].filter(Boolean).join(' — ') || '—',
  },
  { label: 'Requested', width: 28, value: (row) => formatDateTime(row.requested_at) },
  { label: 'Approved by', width: 32, value: (row) => orDash(row.approved_by) },
];

function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const text = value.replace(/[-_]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Builds the Material Transfer Slip (MTS) report as a landscape A4 PDF.
 * Each row is one issuance of inventory to a member or trainee.
 */
export function buildMtsReport(report: TransferSlipReport): jsPDF {
  const { data: rows, disposal, meta } = report;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const tableWidth = pageWidth - MARGIN * 2;
  let y = MARGIN;

  const drawTableHeader = <T,>(columns: ReportColumn<T>[]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setFillColor(235, 235, 235);
    doc.rect(MARGIN, y, tableWidth, 7, 'F');
    let x = MARGIN;
    for (const column of columns) {
      doc.text(column.label, x + 1.5, y + 4.6);
      x += column.width;
    }
    y += 7;
    doc.setFont('helvetica', 'normal');
  };

  const pageIsFull = (needed: number) => y + needed > pageHeight - MARGIN - FOOTER_RESERVE;

  const startNewPage = () => {
    doc.addPage('a4', 'landscape');
    y = MARGIN;
  };

  const ensureSpace = <T,>(needed: number, columns: ReportColumn<T>[]) => {
    if (pageIsFull(needed)) {
      startNewPage();
      drawTableHeader(columns);
    }
  };

  const drawSectionTitle = (title: string) => {
    if (pageIsFull(14)) startNewPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(title, MARGIN, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    y += 8;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Material Transfer Slip (MTS) Report', MARGIN, y + 6);
  y += 11;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const scopeLines = [
    `Talent group: ${meta.talent_group ? humanize(meta.talent_group) : 'All groups'}`,
    `Period: ${meta.from ?? 'Start'} to ${meta.to ?? 'Latest'}`,
    `Generated ${formatDateTime(meta.generated_at)} by ${meta.generated_by ?? 'Unknown'}`,
  ];
  for (const line of scopeLines) {
    doc.text(line, MARGIN, y + 4);
    y += 4.5;
  }
  y += 3;

  const drawTable = <T,>(columns: ReportColumn<T>[], tableRows: T[], emptyMessage: string) => {
    drawTableHeader(columns);

    if (tableRows.length === 0) {
      doc.setFontSize(9);
      doc.text(emptyMessage, MARGIN + 2, y + 6);
      y += 10;
    }

    for (const row of tableRows) {
      const cells = columns.map((column) => doc.splitTextToSize(column.value(row), column.width - 3));
      const rowHeight = Math.max(...cells.map((lines) => lines.length)) * ROW_LINE_HEIGHT + 3;
      ensureSpace(rowHeight, columns);

      let x = MARGIN;
      cells.forEach((lines, index) => {
        doc.text(lines, x + 1.5, y + 4);
        x += columns[index].width;
      });
      y += rowHeight;
      doc.setDrawColor(210, 210, 210);
      doc.line(MARGIN, y, MARGIN + tableWidth, y);
    }
  };

  drawSectionTitle(`Items approved for disposal (${disposal.length})`);
  drawTable(DISPOSAL_COLUMNS, disposal, 'No items are currently approved for disposal.');
  y += 6;

  drawSectionTitle('Issuances (material transfers)');
  drawTable(ISSUANCE_COLUMNS, rows, 'No transfers were recorded for this period.');

  const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);
  ensureSpace(34, ISSUANCE_COLUMNS);
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Total transfers: ${rows.length}    Total units issued: ${totalUnits}`, MARGIN, y + 4);
  y += 14;

  doc.setFont('helvetica', 'normal');
  const signatureLabels = ['Issued by (Property Custodian / Director)', 'Received by (Member / Trainee)'];
  const signatureWidth = 110;
  signatureLabels.forEach((label, index) => {
    const x = MARGIN + index * (signatureWidth + 30);
    doc.line(x, y + 12, x + signatureWidth, y + 12);
    doc.text(label, x, y + 16);
  });

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - MARGIN, pageHeight - 6, { align: 'right' });
  }

  return doc;
}
