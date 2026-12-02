import writeXlsxFile, { type Row, type SheetData } from 'write-excel-file/browser';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PayrollRecord } from '../types';

export function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatMonthYear(month: number, year: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function exportReportToPDF(params: {
  title: string;
  subtitle: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  fileName: string;
}): void {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? 'landscape' : 'portrait' });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('Meridian EMS', 14, 16);

  doc.setFontSize(12);
  doc.setTextColor(37, 99, 235);
  doc.text(params.title, 14, 24);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`${params.subtitle} · Generated ${new Date().toLocaleDateString('en-US')}`, 14, 30);

  autoTable(doc, {
    startY: 36,
    head: [params.columns],
    body: params.rows,
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(`${params.fileName}.pdf`);
}

export async function exportReportToExcel(params: {
  sheetName: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  fileName: string;
}): Promise<void> {
  const headerRow: Row = params.columns.map((col) => ({
    value: col,
    fontWeight: 'bold',
    backgroundColor: '#2563EB',
    color: '#FFFFFF',
  }));

  const dataRows: Row[] = params.rows.map((row) =>
    row.map((cell) =>
      typeof cell === 'number'
        ? { value: cell, type: Number }
        : { value: String(cell), type: String }
    )
  );

  const sheetData: SheetData = [headerRow, ...dataRows];

  const columns = params.columns.map((col, idx) => {
    let maxLen = col.length + 4;
    for (const r of params.rows) {
      const len = String(r[idx] ?? '').length + 3;
      if (len > maxLen) maxLen = Math.min(40, len);
    }
    return { width: Math.max(14, maxLen) };
  });

  await writeXlsxFile(sheetData, {
    columns,
    sheet: params.sheetName.slice(0, 31),
  }).toFile(`${params.fileName}.xlsx`);
}

export function exportPayslipPDF(record: PayrollRecord): void {
  const doc = new jsPDF({ orientation: 'portrait' });
  const emp = record.employeeId;
  const deptName =
    typeof emp.departmentId === 'object' && emp.departmentId ? emp.departmentId.name : 'General';
  const periodLabel = formatMonthYear(record.month, record.year);

  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 32, 'F');

  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('Meridian EMS', 14, 15);
  doc.setFontSize(10);
  doc.text(`Official Salary Payslip · ${periodLabel}`, 14, 23);
  doc.text(record.payslipNumber, 196, 15, { align: 'right' });
  doc.text(`Status: ${record.paidStatus}`, 196, 23, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text('Employee Details', 14, 44);

  autoTable(doc, {
    startY: 48,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 2.5 },
    body: [
      ['Employee Name', emp.fullName, 'Employee ID', emp.employeeCode],
      ['Department', deptName, 'Designation', emp.designation],
      ['Pay Period', periodLabel, 'Attendance', `${record.presentDays} / ${record.workingDays} days`],
    ],
  });

  const afterInfoY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 78;

  autoTable(doc, {
    startY: afterInfoY + 8,
    head: [['Compensation Component', 'Type', 'Amount (USD)']],
    body: [
      ['Basic Salary', 'Earnings', formatCurrency(record.basicSalary)],
      ['Allowances', 'Earnings', formatCurrency(record.allowances)],
      ['Performance Bonus', 'Earnings', formatCurrency(record.bonus)],
      ['Tax & Standard Deductions', 'Deduction', `-${formatCurrency(record.deductions)}`],
      ['Net Payable Salary', 'Total Net', formatCurrency(record.netSalary)],
    ],
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    styles: { fontSize: 10, cellPadding: 4 },
    didParseCell(data) {
      if (data.row.index === 4) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [239, 246, 255];
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated electronically by Meridian EMS on ${new Date().toLocaleDateString('en-US')}.`,
    14,
    finalY + 14
  );

  doc.save(`${record.payslipNumber}_${emp.employeeCode}.pdf`);
}
