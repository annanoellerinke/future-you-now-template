/** Local, conservative import. Returned text is data: never render it as HTML. */
export interface ImportedGoal { id: string; title: string; why: string }
export interface ImportedHabit {
  id: string;
  title: string;
  goalId?: string;
  frequency: 'daily' | 'weekly' | 'monthly' | '';
  weekdays: number[];
  /** Zero means that a monthly date still needs to be chosen. */
  monthDay: number;
  weeklyTarget?: number;
  cue?: string;
  smallVersion?: string;
}
export interface PlanningImport {
  goals: ImportedGoal[];
  habits: ImportedHabit[];
  warnings: string[];
}
export const planningImportLimits = {
  fileBytes: 20 * 1024 * 1024,
  textCharacters: 500_000,
  pdfPages: 200,
  goals: 100,
  habits: 2000,
} as const;

function checkedText(text: string): string {
  if (text.length > planningImportLimits.textCharacters)
    throw new Error('This document has too much text. Import a shorter copy with just your goals and habits (up to 500,000 characters).');
  const result = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (!result) throw new Error('No readable text was found. Paste your goals and habits, or choose a document with selectable text.');
  return result;
}

/** PDF and DOCX code is loaded only after someone chooses that file type. No upload or API call. */
export async function extractPlanningFile(file: File): Promise<{ name: string; text: string }> {
  if (file.size > planningImportLimits.fileBytes) throw new Error('Choose a file smaller than 20 MB. You can also paste the relevant text.');
  if (!file.size) throw new Error('This file is empty. Choose another file or paste your planning text.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  let text: string;
  if (['txt', 'md', 'csv'].includes(extension || '')) {
    text = await file.text();
  } else if (extension === 'pdf') {
    const { extractPdfText } = await import('./planning-pdf.ts');
    text = await extractPdfText(await file.arrayBuffer());
  } else if (extension === 'docx') {
    const { extractDocxText } = await import('./planning-docx.ts');
    text = await extractDocxText(await file.arrayBuffer());
  } else {
    throw new Error('Choose a PDF, DOCX, TXT, MD, or CSV file. For an older Word document, save a DOCX copy first.');
  }
  return { name: file.name, text: checkedText(text) };
}

type Fields = Partial<Record<'goal' | 'habit' | 'why' | 'frequency' | 'weekdays' | 'monthDay' | 'weeklyTarget' | 'cue' | 'smallVersion' | 'date', string>>;
type Field = keyof Fields;
const aliases: Record<string, Field> = {
  goal: 'goal', goals: 'goal', 'goal title': 'goal', 'linked goal': 'goal', objective: 'goal',
  habit: 'habit', habits: 'habit', 'habit name': 'habit', 'habit title': 'habit', task: 'habit', action: 'habit', routine: 'habit',
  why: 'why', reason: 'why', 'why it matters': 'why', motivation: 'why',
  frequency: 'frequency', recurrence: 'frequency', schedule: 'frequency', 'how often': 'frequency', repeat: 'frequency',
  weekdays: 'weekdays', days: 'weekdays', 'days of week': 'weekdays', 'specific days': 'weekdays',
  'month day': 'monthDay', 'monthly date': 'monthDay', 'day of month': 'monthDay',
  'weekly target': 'weeklyTarget', 'times per week': 'weeklyTarget',
  cue: 'cue', trigger: 'cue', 'after when': 'cue',
  'small version': 'smallVersion', 'smaller version': 'smallVersion', 'busy day version': 'smallVersion', 'smaller goal': 'smallVersion',
  date: 'date',
};
const plain = (s: string) => s.trim().replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^__(.*?)__$/, '$1').trim();
const normalized = (s: string) => plain(s).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').replace(/:$/, '').trim();
const fieldName = (s: string): Field | undefined => aliases[normalized(s)];

function stableId(kind: string, title: string, index: number) {
  let hash = 2166136261;
  for (let i = 0; i < title.length; i++) hash = Math.imul(hash ^ title.charCodeAt(i), 16777619);
  return `import-${kind}-${(hash >>> 0).toString(36)}-${index}`;
}

// RFC-style quoted cells, including embedded newlines. Formula-looking cells remain inert strings.
function delimitedRows(text: string, delimiter: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === '"' && !cell.trim() && !closed) { quoted = true; cell = ''; }
    else if (c === delimiter) { row.push(cell.trim()); cell = ''; closed = false; }
    else if (c === '\n') { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; closed = false; }
    else if (closed && c.trim()) return null;
    else cell += c;
  }
  if (quoted) return null;
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const dayNames: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5, sat: 6, saturday: 6,
};
function parseDays(value: string): number[] | undefined {
  const v = normalized(value).replace(/\./g, '').replace(/\bevery\s+/g, '').replace(/\bon\s+/g, '');
  if (/^(?:weekdays|monday (?:to|through) friday)$/.test(v)) return [1, 2, 3, 4, 5];
  if (v === 'weekends') return [0, 6];
  if (/^m\s*\/\s*w\s*\/\s*f$/.test(v)) return [1, 3, 5];
  const range = value.toLowerCase().match(/^\s*(\w+)\s*[-–]\s*(\w+)\s*$/);
  if (range && dayNames[range[1]] !== undefined && dayNames[range[2]] !== undefined) {
    const days = [dayNames[range[1]]];
    while (days.at(-1) !== dayNames[range[2]] && days.length < 7) days.push((days.at(-1)! + 1) % 7);
    return days.sort((a, b) => a - b);
  }
  const tokens = v.replace(/\band\b/g, ',').split(/[\s,;/&]+/).filter(Boolean);
  if (!tokens.length || tokens.some(t => dayNames[t.replace(/s$/, '')] === undefined && dayNames[t] === undefined)) return undefined;
  return [...new Set(tokens.map(t => dayNames[t] ?? dayNames[t.replace(/s$/, '')]))].sort((a, b) => a - b);
}
function parseSchedule(fields: Fields): Pick<ImportedHabit, 'frequency' | 'weekdays' | 'monthDay' | 'weeklyTarget'> {
  const empty = { frequency: '' as const, weekdays: [] as number[], monthDay: 0 };
  const value = normalized(fields.frequency || '');
  // Unsupported and conditional intervals must never quietly become daily/weekly.
  if (/\b(?:every other|alternate|alternating|fortnight|biweekly|quarterly|yearly|annually|as needed|if|except)\b/.test(value)) return empty;
  const days = fields.weekdays?.trim() ? parseDays(fields.weekdays) : undefined;
  if (fields.weekdays?.trim() && !days) return empty;
  const inlineDays = parseDays(value.replace(/^weekly\s*[:—–-]?\s*/, ''));
  const targetMatch = value.match(/^(?:(?:weekly\s*[:—–-]?\s*)?([1-7])\s*(?:x|times?|days?)?\s*(?:\/|a |per |each )\s*week|(?:once|twice)\s+(?:a|per|each)\s+week)$/);
  const explicitTarget = fields.weeklyTarget?.trim();
  if (explicitTarget && !/^[1-7]$/.test(explicitTarget)) return empty;
  const inlineTarget = targetMatch ? (targetMatch[1] ? Number(targetMatch[1]) : value.startsWith('twice') ? 2 : 1) : undefined;
  if (explicitTarget && inlineTarget && Number(explicitTarget) !== inlineTarget) return empty;
  const target = explicitTarget ? Number(explicitTarget) : inlineTarget;
  if (days && inlineDays && days.join(',') !== inlineDays.join(',')) return empty;
  const monthlyMatch = value.match(/^(?:monthly\s*:?\s*(?:on\s*)?|(?:on\s*)?)(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+(?:of\s+)?(?:every|each|the)\s+month)?$/);
  const everyMonthMatch = value.match(/^(?:every|each) month(?: on)? (?:the )?(\d{1,2})(?:st|nd|rd|th)?$/);
  const lastDay = /^(?:monthly\s*[:—–-]?\s*)?(?:on\s+)?(?:the\s+)?last day (?:of\s+)?(?:every|each|the) month$/.test(value);
  const monthly = /^(?:monthly|every month|once (?:a|per) month)$/.test(value) || !!monthlyMatch && /month/.test(value) || !!everyMonthMatch || lastDay;
  if (monthly || fields.monthDay?.trim()) {
    if (days || target || (value && !monthly)) return empty;
    const inlineDate = monthlyMatch?.[1] || everyMonthMatch?.[1] || (lastDay ? '31' : '');
    if (fields.monthDay?.trim() && inlineDate && Number.parseInt(fields.monthDay) !== Number(inlineDate)) return empty;
    const date = fields.monthDay?.trim() || inlineDate;
    const day = /^(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?$/.test(date) ? Number.parseInt(date) : 0;
    return { frequency: 'monthly', weekdays: [], monthDay: day };
  }
  if (/^(?:daily|every day|everyday|each day|once (?:a|per) day)$/.test(value)) {
    return days || target ? empty : { frequency: 'daily', weekdays: [], monthDay: 0 };
  }
  if (days || inlineDays || target || value === 'weekly' || value === 'every week') {
    if (value && !inlineDays && !targetMatch && !/^(weekly|every week)$/.test(value)) return empty;
    if (target && (days || inlineDays)) return empty;
    return { frequency: 'weekly', weekdays: days || inlineDays || [], monthDay: 0, ...(target ? { weeklyTarget: target } : {}) };
  }
  return empty;
}

/** Explicit structure only. This is not semantic/AI analysis; review every result alongside the source text. */
export function parsePlanningText(input: string): PlanningImport {
  const output: PlanningImport = { goals: [], habits: [], warnings: [] };
  if (!input.trim()) return { ...output, warnings: ['Add your planning text to begin.'] };
  const text = checkedText(input);
  const warnings = new Set<string>();
  const goalMap = new Map<string, ImportedGoal>();
  const addGoal = (title: string, why = '') => {
    title = plain(title);
    if (!title) return undefined;
    const old = goalMap.get(title);
    if (old) { if (!old.why && why) old.why = why; return old; }
    if (output.goals.length >= planningImportLimits.goals) { warnings.add('Only the first 100 goals were included. Review the remaining source text manually.'); return undefined; }
    const goal = { id: stableId('goal', title, output.goals.length), title, why };
    goalMap.set(title, goal); output.goals.push(goal); return goal;
  };
  const addHabit = (fields: Fields, contextGoal?: ImportedGoal) => {
    const title = plain(fields.habit || '');
    if (!title) return;
    if (output.habits.length >= planningImportLimits.habits) { warnings.add('Only the first 2,000 habits were included. Review the remaining source text manually.'); return; }
    const goal = fields.goal ? addGoal(fields.goal, fields.why) : contextGoal;
    const schedule = parseSchedule(fields);
    const habit: ImportedHabit = { id: stableId('habit', title, output.habits.length), title, ...schedule,
      ...(goal ? { goalId: goal.id } : {}), ...(fields.cue ? { cue: fields.cue } : {}), ...(fields.smallVersion ? { smallVersion: fields.smallVersion } : {}) };
    output.habits.push(habit);
    if (!habit.frequency) warnings.add(`Choose a schedule for “${title}”; its frequency was missing or could not be read safely.`);
    else if (habit.frequency === 'weekly' && !habit.weekdays.length && !habit.weeklyTarget) warnings.add(`Choose specific days or a weekly target for “${title}”.`);
    else if (habit.frequency === 'monthly' && !habit.monthDay) warnings.add(`Choose a day of the month for “${title}”.`);
    if (fields.date) warnings.add('Dated tracker rows were read as drafts, not completed tasks. Review duplicates and choose recurring schedules before adding them.');
  };
  const readTable = (rows: string[][]): boolean => {
    const header = rows[0]?.map(fieldName) || [];
    if (!header.includes('goal') && !header.includes('habit')) return false;
    const used = header.filter(Boolean);
    if (new Set(used).size !== used.length) { warnings.add('A table has repeated column names. Review that table manually.'); return true; }
    for (const row of rows.slice(1)) {
      if (row.every(cell => /^:?-+:?$/.test(cell))) continue;
      if (row.length !== header.length) { warnings.add('A table row has a different number of cells. It was left for manual review.'); continue; }
      const fields: Fields = {};
      header.forEach((field, i) => { if (field && row[i]) fields[field] = row[i]; });
      if (fields.habit) addHabit(fields);
      else if (fields.goal) addGoal(fields.goal, fields.why);
    }
    return true;
  };
  // A CSV/TSV file must have recognizable headers, not merely commas in prose.
  let wholeTable = false;
  for (const delimiter of [',', '\t']) {
    const first = delimitedRows(text.split('\n')[0], delimiter)?.[0];
    if (first && first.length > 1 && first.some(cell => ['goal', 'habit'].includes(fieldName(cell) || ''))) {
      const rows = delimitedRows(text, delimiter);
      if (rows) wholeTable = readTable(rows);
      else { warnings.add('This table contains an unclosed or invalid quoted cell. Correct it or review the source text manually.'); wholeTable = true; }
      if (wholeTable) break;
    }
  }
  if (!wholeTable) {
    const lines = text.split('\n');
    let section: 'goals' | 'habits' | '' = '', sectionFrequency = '', activeGoal: ImportedGoal | undefined;
    let annualGoalNumber: number | undefined;
    let pending: Fields | undefined;
    const flush = () => { if (pending) addHabit(pending, activeGoal); pending = undefined; };
    const outlineBoundary = (raw: string) => /^#{1,6}\s+/.test(raw) ||
      /^(?:\d{1,2}\s*\/\s*\S|return to it\s*\/|monthly reflection\b|(?:daily |weekly |monthly )?(?:habits?|routines?)\s*[.:]?$)/i.test(plain(raw));
    // The completed annual worksheet places category labels and prose between numbered
    // goal titles. Activate this narrower reader only when the first list item after an
    // explicit annual-goals heading is numbered 1; ordinary bullet-list imports stay unchanged.
    const numberedAnnualOutline = (heading: string, index: number) => {
      if (!/^(?:my|our)\s+\d{4}\s+goals\s*[.:]?$/i.test(heading)) return false;
      for (let n = index + 1; n < lines.length; n++) {
        const next = lines[n].trim();
        if (!next) continue;
        if (outlineBoundary(next)) return false;
        if (/^(?:[-*+•‣▪●]\s+|\d+[.)]\s+)/.test(next)) return /^0*1[.)]\s+\S/.test(next);
      }
      return false;
    };
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const outlineHeading = plain(raw.replace(/^#{1,6}\s+/, ''));
      if (numberedAnnualOutline(outlineHeading, i)) {
        flush(); section = ''; sectionFrequency = ''; activeGoal = undefined; annualGoalNumber = 1;
        continue;
      }
      if (annualGoalNumber !== undefined) {
        if (outlineBoundary(raw)) annualGoalNumber = undefined;
        else {
          const goal = raw.match(/^(\d{1,3})[.)]\s+(.+)$/);
          if (goal) {
            if (Number(goal[1]) !== annualGoalNumber) {
              annualGoalNumber = undefined;
              warnings.add('A numbered goals section has a gap or restarted numbering. Later items were left in the source notes for review.');
            } else {
              addGoal(goal[2]); annualGoalNumber++;
            }
          }
          // Category headings, descriptive paragraphs, metrics, and embedded instruction
          // text are retained in the source document, never promoted to goals or habits.
          continue;
        }
      }
      if (raw.includes('|') && lines[i + 1]?.includes('|')) {
        const table: string[][] = [];
        let end = i;
        while (end < lines.length && lines[end].includes('|')) {
          table.push(lines[end].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(s => s.replace(/\\\|/g, '|').trim())); end++;
        }
        if (readTable(table)) { flush(); i = end - 1; section = ''; activeGoal = undefined; continue; }
      }
      const bullet = /^(?:[-*+•‣▪]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s*)?/.test(raw);
      const line = plain(raw.replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+•‣▪]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s*)?/, ''));
      const heading = normalized(line).replace(/^(?:my |our )?(?:\d{4} )?/, '').replace(/ for \d{4}$/, '');
      const sectionMatch = heading.match(/^(?:(daily|weekly|monthly) )?(goals?|habits?|routines?)$/);
      if (sectionMatch) {
        if (section === 'goals') activeGoal = undefined;
        flush(); section = sectionMatch[2].startsWith('goal') ? 'goals' : 'habits'; sectionFrequency = sectionMatch[1] || '';
        if (section === 'goals') activeGoal = undefined;
        continue;
      }
      const labeled = line.replace(/^\*\*([^*]+):\*\*\s*/, '$1: ').match(/^([^:]{1,40}):\s*(.+)$/);
      const label = labeled ? fieldName(labeled[1]) : undefined;
      if (labeled && label) {
        const value = plain(labeled[2]);
        if (label === 'goal') { flush(); activeGoal = addGoal(value); section = 'habits'; sectionFrequency = ''; }
        else if (label === 'habit') { flush(); pending = { habit: value, frequency: sectionFrequency }; section = 'habits'; }
        else if (label === 'why' && !pending && activeGoal) activeGoal.why = value;
        else if (pending) pending[label] = value;
        continue;
      }
      if (bullet && section === 'goals') { flush(); activeGoal = addGoal(line); continue; }
      if (bullet && section === 'habits') {
        flush();
        const parts = line.split(/\s*;\s*/);
        pending = { habit: parts.shift()!, frequency: sectionFrequency };
        for (const part of parts) {
          const m = part.match(/^([^:]{1,40}):\s*(.+)$/), field = m ? fieldName(m[1]) : undefined;
          if (field && m) pending[field] = m[2];
          else pending.habit += `; ${part}`;
        }
        // Only a clearly delimited schedule is separated from the original habit wording.
        const tail = pending.habit!.match(/^(.*?)\s+[—–]\s+(.+)$/);
        if (tail && parseSchedule({ frequency: tail[2] }).frequency) { pending.habit = tail[1]; pending.frequency = tail[2]; }
        continue;
      }
      // A new unrelated heading or prose ends a list; it is not turned into a goal.
      flush(); section = ''; sectionFrequency = ''; activeGoal = undefined;
    }
    flush();
  }
  if (!output.goals.length && !output.habits.length)
    warnings.add('No explicit goal or habit lists were found. Your text is available for review; add goals and habits yourself or use headings such as “Goals” and “Habits” with bullet lists.');
  else warnings.add('Review every imported item against your document. Only explicit lists, labels, and table columns were read; other details may need to be added manually.');
  output.warnings = [...warnings];
  return output;
}
