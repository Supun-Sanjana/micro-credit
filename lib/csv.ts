export const CSV_BOM = "\uFEFF"

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return ""
  }

  let s: string
  let isNumericOriginal = false

  if (value instanceof Date) {
    s = value.toISOString()
  } else if (
    typeof value === "object" &&
    value !== null &&
    (value.constructor?.name === "Decimal" || typeof (value as any).toFixed === "function")
  ) {
    s = String(value)
    isNumericOriginal = true
  } else if (typeof value === "object") {
    s = JSON.stringify(value)
  } else {
    s = String(value)
    if (typeof value === "number" || typeof value === "bigint") {
      isNumericOriginal = true
    }
  }

  if (
    !isNumericOriginal &&
    (s.startsWith("=") ||
      s.startsWith("+") ||
      s.startsWith("-") ||
      s.startsWith("@") ||
      s.startsWith("\t") ||
      s.startsWith("\r"))
  ) {
    s = "'" + s
  }

  if (s.includes('"') || s.includes(",") || s.includes("\n") || s.includes("\r")) {
    s = `"${s.replace(/"/g, '""')}"`
  }

  return s
}

export function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",") + "\r\n"
}

/** Read comma-separated records, including quoted commas, quotes and line breaks. */
export function parseCsv(text: string): Array<{ line: number; cells: string[] }> {
  const source = text.replace(/^\uFEFF/, "")
  const records: Array<{ line: number; cells: string[] }> = []
  let cells: string[] = []
  let cell = ""
  let quoted = false
  let closedQuote = false
  let line = 1
  let recordLine = 1

  for (let i = 0; i <= source.length; i++) {
    const char = source[i]
    if (quoted && char === '"' && source[i + 1] === '"') {
      cell += '"'
      i++
    } else if (quoted && char === '"') {
      quoted = false
      closedQuote = true
    } else if (quoted) {
      if (char === undefined) throw new Error("Unclosed quoted field on line " + recordLine + ".")
      if (char === "\n" || (char === "\r" && source[i + 1] !== "\n")) line++
      cell += char
    } else if (char === '"' && !cell.trim() && !closedQuote) {
      cell = ""
      quoted = true
    } else if (char === "," || char === "\r" || char === "\n" || char === undefined) {
      cells.push(cell.trim())
      cell = ""
      closedQuote = false
      if (char !== ",") {
        if (cells.length > 1 || cells[0]) records.push({ line: recordLine, cells })
        cells = []
        if (char === "\r" && source[i + 1] === "\n") i++
        recordLine = ++line
      }
    } else if (char === '"' || (closedQuote && char.trim())) {
      throw new Error("Unexpected character in a quoted field on line " + line + ".")
    } else if (!closedQuote) {
      cell += char
    }
  }
  return records
}
