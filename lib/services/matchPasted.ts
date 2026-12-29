import { BRANCHES } from "@/lib/config/branches";

/** Finds the students a company named in its reply. It never guesses: a name must fit one student exactly. */

export interface Person {
  studentId: string;
  name: string;
  email: string;
}

export interface Unmatched {
  /** What was pasted. */
  text: string;
  /** SEVERAL: it fits all of `students`. NONE: nobody on the list, and `students` are only similar. */
  problem: "NONE" | "SEVERAL";
  students: Person[];
}

export interface PastedMatch {
  matched: Person[];
  notMatched: Unmatched[];
}

const EMAIL = /[^\s<>(),;:"|]+@[^\s<>(),;:"|]+\.[^\s<>(),;:"|]+/g;
const SEPARATOR = /[,;\t|&]|\sand\s/i;
const MAX_SIMILAR = 5;

type Found = { person: Person } | Unmatched;

export function matchPasted(text: string, people: readonly Person[]): PastedMatch {
  const found = text.split(/\r?\n/).filter((line) => line.trim() !== "").flatMap((line) => readLine(line, people));
  const matched = new Map(found.flatMap((one) => ("person" in one ? [[one.person.studentId, one.person] as const] : [])));
  const notMatched = new Map(found.flatMap((one) => ("person" in one ? [] : [[one.text, one] as const])));
  return { matched: [...matched.values()], notMatched: [...notMatched.values()] };
}

/** One line is one person when it holds an email. Otherwise it may be a list of names. */
function readLine(line: string, people: readonly Person[]): Found[] {
  const emails = line.match(EMAIL) ?? [];
  if (emails.length > 1) {
    // One contact per comma. Emails with only spaces between them each stand alone.
    const contacts = line.split(SEPARATOR).flatMap((part) => {
      const inPart = part.match(EMAIL) ?? [];
      return inPart.length > 1 ? inPart : [part];
    });
    return contacts.filter(isName).flatMap((contact) => readLine(contact, people));
  }
  const rest = line.replace(EMAIL, " ");
  if (emails.length === 1) return [readContact(line, emails[0], rest, people)];
  const whole = withName(rest, people);
  if (whole.length > 0) return [toFound(rest, whole, people)];
  return rest.split(SEPARATOR).filter(isName).map((part) => toFound(part, withName(part, people), people));
}

/** An email decides, unless the name beside it is someone else's. A private address falls back to the name. */
function readContact(line: string, email: string, rest: string, people: readonly Person[]): Found {
  const owner = people.find((person) => person.email.toLowerCase() === email.toLowerCase());
  const named = [rest, ...rest.split(SEPARATOR)].map((part) => withName(part, people)).find((some) => some.length > 0) ?? [];
  if (!owner) return toFound(line, named, people);
  const isSame = named.length === 0 || named.includes(owner);
  return isSame ? { person: owner } : { text: line.trim(), problem: "SEVERAL", students: [owner, ...named] };
}

function toFound(text: string, fitting: readonly Person[], people: readonly Person[]): Found {
  if (fitting.length === 1) return { person: fitting[0] };
  if (fitting.length > 1) return { text: text.trim(), problem: "SEVERAL", students: [...fitting] };
  return { text: text.trim(), problem: "NONE", students: similarTo(text, people) };
}

/** Words of a name, without case, accents, dots or the number in front. */
const wordsOf = (text: string): string[] =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [];

/** "Rao, Asha" and "Asha Rao" are the same name. */
const nameKey = (text: string): string => wordsOf(text).toSorted().join(" ");

function withName(text: string, people: readonly Person[]): Person[] {
  const key = nameKey(text);
  return key === "" ? [] : people.filter(({ name }) => nameKey(name) === key);
}

/** Leaves out what a pasted table has beside names, such as "8.2" and "CSE". */
const isName = (part: string): boolean => wordsOf(part).length > 0 && !Object.hasOwn(BRANCHES, part.trim().toUpperCase());

/** Someone whose name holds every pasted word, or the other way round, such as "Asha" for "Asha Rao". */
function similarTo(text: string, people: readonly Person[]): Person[] {
  const words = new Set(wordsOf(text));
  if (words.size === 0) return [];
  const isSimilar = ({ name }: Person) => {
    const own = new Set(wordsOf(name));
    return own.size > 0 && (own.isSubsetOf(words) || words.isSubsetOf(own));
  };
  return people.filter(isSimilar).slice(0, MAX_SIMILAR);
}
