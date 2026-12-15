import JSZip from "jszip";
import * as XLSX from "xlsx";

type ExportValue = string | number | boolean | null | undefined;
type ExportColumn = { header: string; key: string };

export class ExportWorksheet {
  columns: ExportColumn[] = [];
  private rows: Record<string, ExportValue>[] = [];
  private maximumWidth = 42;

  constructor(readonly name: string) {}

  addRow(row: Record<string, ExportValue>): void {
    this.rows.push(row);
  }

  fitColumns(maximumWidth: number): void {
    this.maximumWidth = maximumWidth;
  }

  toSheet(): XLSX.WorkSheet {
    const rows = [
      this.columns.map(({ header }) => header),
      ...this.rows.map((row) => this.columns.map(({ key }) => row[key] ?? "")),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = this.columns.map((_, index) => {
      let width = 12;
      for (const row of rows) width = Math.max(width, String(row[index] ?? "").length + 2);
      return { wch: Math.min(width, this.maximumWidth) };
    });
    return sheet;
  }
}

function appendXmlEntry(xml: string, group: string, entry: string): { xml: string; index: number } {
  const opening = new RegExp(`<${group} count="(\\d+)">`);
  const count = xml.match(opening)?.[1];
  if (count === undefined || !xml.includes(`</${group}>`)) throw new Error("Invalid XLSX style table");
  const index = Number(count);
  return {
    index,
    xml: xml.replace(opening, `<${group} count="${index + 1}">`).replace(`</${group}>`, `${entry}</${group}>`),
  };
}

async function applySheetFormatting(zip: JSZip, sheetCount: number): Promise<void> {
  const stylePath = "xl/styles.xml";
  const styles = await zip.file(stylePath)?.async("string");
  if (!styles) throw new Error("XLSX stylesheet missing");
  const font = appendXmlEntry(styles, "fonts", '<font><b/><sz val="11"/><name val="Calibri"/></font>');
  const header = appendXmlEntry(font.xml, "cellXfs",
    `<xf numFmtId="0" fontId="${font.index}" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`);
  zip.file(stylePath, header.xml);
  const views = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';
  for (let i = 1; i <= sheetCount; i++) {
    const path = `xl/worksheets/sheet${i}.xml`;
    const xml = await zip.file(path)?.async("string");
    if (!xml) throw new Error("XLSX worksheet missing");
    const previousViews = /<sheetViews(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/sheetViews>)/;
    const updated = previousViews.test(xml)
      ? xml.replace(previousViews, views)
      : xml.replace(/<(?:sheetFormatPr|cols|sheetData)(?=[\s>])/, (m) => views + m);
    const firstRow = /<row\b[^>]*\br="1"[^>]*>[\s\S]*?<\/row>/;
    if (updated === xml || !firstRow.test(updated)) throw new Error("XLSX header missing");
    zip.file(path, updated.replace(firstRow, (row) => row.replace(/<c\b[^>]*>/g, (cell) => {
      const start = cell.replace(/\s+s="\d+"/, "");
      return start.replace(/(\/?>)$/, ` s="${header.index}"$1`);
    })));
  }
}

export class ExportWorkbook {
  creator = "ORI CRUIT HUB";
  created = new Date();
  private sheets: ExportWorksheet[] = [];

  addWorksheet(name: string): ExportWorksheet {
    const sheet = new ExportWorksheet(name);
    this.sheets.push(sheet);
    return sheet;
  }

  readonly xlsx = {
    writeBuffer: async (): Promise<Buffer> => {
      const workbook = XLSX.utils.book_new();
      workbook.Props = { Author: this.creator, CreatedDate: this.created };
      for (const sheet of this.sheets) XLSX.utils.book_append_sheet(workbook, sheet.toSheet(), sheet.name);
      const input: Buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx", cellStyles: true });
      const zip = await JSZip.loadAsync(input);
      await applySheetFormatting(zip, this.sheets.length);
      return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    },
  };
}

