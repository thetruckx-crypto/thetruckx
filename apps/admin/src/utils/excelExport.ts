export type ExcelCellValue = string | number | boolean | null | undefined;

export interface ExcelSheet {
  name: string;
  headers: string[];
  rows: ExcelCellValue[][];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  let clean = raw.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let candidate = clean;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter++})`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function renderCell(val: ExcelCellValue, styleId?: string): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `<Cell${styleAttr}><Data ss:Type="Number">${val}</Data></Cell>`;
  }
  const str = val === null || val === undefined ? '' : String(val);
  return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(str)}</Data></Cell>`;
}

/**
 * Exports one or more worksheets as a multi-sheet Excel workbook (.xls SpreadsheetML).
 * Compatible with Microsoft Excel, LibreOffice Calc, and Google Sheets without external dependencies.
 */
export function downloadMultiSheetExcel(filename: string, sheets: ExcelSheet[]): void {
  const usedNames = new Set<string>();

  const worksheetsXml = sheets
    .map((sheet) => {
      const sheetName = sanitizeSheetName(sheet.name, usedNames);
      const headerRowXml = `<Row ss:Height="24">${sheet.headers.map((h) => renderCell(h, 'HeaderStyle')).join('')}</Row>`;
      const dataRowsXml = sheet.rows
        .map((row) => `<Row>${row.map((cell) => renderCell(cell, 'BodyStyle')).join('')}</Row>`)
        .join('\n');

      const colXml = sheet.headers
        .map(() => `<Column ss:AutoFitWidth="1" ss:Width="135"/>`)
        .join('');

      return `
  <Worksheet ss:Name="${escapeXml(sheetName)}">
    <Table>
      ${colXml}
      ${headerRowXml}
      ${dataRowsXml}
    </Table>
  </Worksheet>`;
    })
    .join('\n');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="HeaderStyle">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F172A" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="BodyStyle">
   <Font ss:FontName="Calibri" ss:Size="10.5"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
 </Styles>
 ${worksheetsXml}
</Workbook>`;

  const safeName = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  const blob = new Blob([workbookXml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
