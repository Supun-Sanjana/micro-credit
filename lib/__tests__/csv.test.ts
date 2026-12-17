import { csvCell, csvRow, CSV_BOM, parseCsv } from "../csv"
import { formatMemberNumber, nextMemberSequences } from "../member-number"

describe("CSV Utility", () => {
  describe("csvCell", () => {
    it("handles null and undefined", () => {
      expect(csvCell(null)).toBe("")
      expect(csvCell(undefined)).toBe("")
    })

    it("formats Date as ISO string", () => {
      const d = new Date("2026-10-06T12:00:00.000Z")
      expect(csvCell(d)).toBe("2026-10-06T12:00:00.000Z")
    })

    it("handles plain values without quoting", () => {
      expect(csvCell("plain text")).toBe("plain text")
      expect(csvCell(42)).toBe("42")
      expect(csvCell(true)).toBe("true")
    })

    it("guards against formula injection for strings", () => {
      expect(csvCell("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)")
      expect(csvCell("+1")).toBe("'+1")
      expect(csvCell("-5")).toBe("'-5")
      expect(csvCell("@cmd")).toBe("'@cmd")
      expect(csvCell("\tTabbed")).toBe("'\tTabbed")
      expect(csvCell("\rCarriage")).toBe('"\'\rCarriage"')
    })

    it("does not guard numeric negative values", () => {
      expect(csvCell(-5)).toBe("-5")
      expect(csvCell(BigInt(-10))).toBe("-10")
    })

    it("wraps and escapes strings containing quotes, commas, or newlines", () => {
      expect(csvCell('He said "Hello"')).toBe('"He said ""Hello"""')
      expect(csvCell("Apples, Oranges")).toBe('"Apples, Oranges"')
      expect(csvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"')
      expect(csvCell("Line 1\rLine 2")).toBe('"Line 1\rLine 2"')
      
      // Combine formula guard and quoting
      expect(csvCell('=SUM("A1,A2")')).toBe('"' + "'=SUM(\"\"A1,A2\"\")" + '"')
    })
  })

  describe("member import", () => {
    it("reads BOM and quoted fields and tracks the physical line of each record", () => {
      const text = CSV_BOM + 'name,nic,address\r\n"Perera, N.",123,"A ""quoted"" address\r\nColombo"\r\n\r\nSilva,456,Galle'
      expect(parseCsv(text)).toEqual([
        { line: 1, cells: ["name", "nic", "address"] },
        { line: 2, cells: ["Perera, N.", "123", 'A "quoted" address\r\nColombo'] },
        { line: 5, cells: ["Silva", "456", "Galle"] },
      ])
    })

    it("rejects incomplete quoted records", () => {
      expect(() => parseCsv('name,nic\n"Perera,123')).toThrow("Unclosed quoted field on line 2")
    })

    it("continues after the highest number when an earlier number was deleted", () => {
      const sequences = nextMemberSequences([
        { memberNumber: "QA/001/002" },
        { memberNumber: "QA/001/104" },
        { memberNumber: "QA/002/001" },
      ])
      expect(formatMemberNumber("QA/001", sequences.get("QA/001") ?? 1)).toBe("QA/001/105")
      expect(formatMemberNumber("QA/002", sequences.get("QA/002") ?? 1)).toBe("QA/002/002")
    })
  })

  describe("csvRow", () => {
    it("joins cells with commas and appends crlf", () => {
      const row = csvRow(["A", 1, null, "Hello, World", -5])
      expect(row).toBe('A,1,,"Hello, World",-5\r\n')
    })
  })
})
