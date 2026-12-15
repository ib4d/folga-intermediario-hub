import assert from "node:assert/strict";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { ExportWorkbook } from "../src/lib/xlsx-export";
import {
  buildBrokersWorkbook,
  buildBrokerLeadsWorkbook,
} from "../src/lib/brokers/export";
import { buildBrokerInvoicesWorkbook } from "../src/lib/brokers/invoice-export";

async function main() {
  const book = new ExportWorkbook();
  const candidates = book.addWorksheet("Candidatos");
  candidates.columns = [{ key: "name", header: "Nombre" }, { key: "total", header: "Total" }];
  candidates.fitColumns(40);
  candidates.addRow({ name: "Ágata & João <QA>", total: 25.5 });
  candidates.addRow({ name: "=1+2", total: 0 });
  const legal = book.addWorksheet("Revisión Legal");
  legal.columns = [{ key: "status", header: "Estado" }];
  const bytes = await book.xlsx.writeBuffer();
  const parsed = XLSX.read(bytes, { type: "buffer", cellStyles: true });
  assert.deepEqual(parsed.SheetNames, ["Candidatos", "Revisión Legal"]);
  assert.equal(parsed.Props?.Author, "ORI CRUIT HUB");
  assert.deepEqual(XLSX.utils.sheet_to_json(parsed.Sheets.Candidatos, { header: 1 }), [
    ["Nombre", "Total"], ["Ágata & João <QA>", 25.5], ["=1+2", 0],
  ]);
  assert.equal(parsed.Sheets.Candidatos.A3.f, undefined);
  assert.equal(parsed.Sheets.Candidatos.A3.t, "s");
  assert(parsed.Sheets.Candidatos["!cols"]?.[0]?.width);
  assert.equal(parsed.Sheets["Revisión Legal"].A1.v, "Estado");
  const zip = await JSZip.loadAsync(bytes);
  const styles = await zip.file("xl/styles.xml")?.async("string");
  assert.match(styles ?? "", /<font><b\/>/);
  assert.match(styles ?? "", /<alignment horizontal="center" vertical="center"\/>/);
  for (const i of [1, 2]) {
    const xml = await zip.file(`xl/worksheets/sheet${i}.xml`)?.async("string");
    assert.match(xml ?? "", /<pane\b[^>]*state="frozen"/);
    assert.match(xml ?? "", /<c r="A1"[^>]*s="1"/);
  }
  for (const [result, name] of [
    [await buildBrokersWorkbook([]), "Brokers"],
    [await buildBrokerLeadsWorkbook([]), "Leads"],
    [await buildBrokerInvoicesWorkbook([]), "Facturas"],
  ] as const) {
    const output = XLSX.read(await result.xlsx.writeBuffer(), { type: "buffer" });
    assert.deepEqual(output.SheetNames, [name]);
    assert(typeof output.Sheets[name].A1.v === "string");
  }
  console.log("XLSX_FORMAT_AND_EXPORTERS_PASS");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

