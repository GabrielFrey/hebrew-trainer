/**
 * What each exam opened before the lessons moved between Alef and Bet (content at bbd58cd).
 * A passed exam keeps those lessons open. Exam records carry no version, so this is added to
 * what the exam covers now. Frozen: do not regenerate from newer content.
 */
type Part = string | [string, number, number];

const OPENED: Record<string, Part[]> = {
  "exam-beginner": ["script-lookalikes","script-dagesh-ktav","grammar-gender","grammar-definite","grammar-adjectives","grammar-pronouns","roots-shoresh","verbs-paal-present","vocab-family","vocab-shuk","vocab-numbers","vocab-colors","vocab-home","convo-introductions","convo-shuk","convo-transport","convo-cafe","convo-phone","convo-emergency","gimel-verbs-past-1","gimel-verbs-past-2",["src-beginner",1,210]],
  "exam-beginner-11": [["src-beginner",101,110]],
  "exam-beginner-12": [["src-beginner",111,120]],
  "exam-beginner-13": [["src-beginner",121,130]],
  "exam-beginner-14": [["src-beginner",131,140]],
  "exam-beginner-15": [["src-beginner",141,150]],
  "exam-beginner-16": [["src-beginner",151,160]],
  "exam-beginner-17": [["src-beginner",161,170]],
  "exam-beginner-18": [["src-beginner",171,180]],
  "exam-beginner-19": [["src-beginner",181,190]],
  "exam-beginner-20": [["src-beginner",191,200]],
  "exam-beginner-21": [["src-beginner",201,210]],
  "exam-elementary-1": [["src-beginner",211,220]],
  "exam-elementary-2": [["src-beginner",221,230]],
  "exam-elementary-3": [["src-beginner",231,240]],
  "exam-elementary-4": [["src-beginner",241,250]],
  "exam-elementary-5": [["src-beginner",251,260]],
  "exam-elementary-6": [["src-beginner",261,270]],
  "exam-elementary-7": [["src-beginner",271,280]],
  "exam-elementary-8": [["src-beginner",281,290]],
  "exam-elementary-9": [["src-beginner",291,300]],
  "exam-elementary-10": [["src-elementary",1,10]],
  "exam-elementary-11": [["src-elementary",11,20]],
  "exam-elementary-12": [["src-elementary",21,30]],
  "exam-elementary-13": [["src-elementary",31,40]],
  "exam-elementary-14": [["src-elementary",41,50]],
  "exam-elementary-15": [["src-elementary",51,60]],
  "exam-elementary-16": [["src-elementary",61,70]],
  "exam-elementary-17": [["src-elementary",71,80]],
  "exam-elementary-18": [["src-elementary",81,90]],
  "exam-elementary-19": [["src-elementary",91,100]],
  "exam-elementary-20": [["src-elementary",101,110]],
  "exam-elementary-21": [["src-elementary",111,120]],
  "exam-elementary-22": [["src-elementary",121,130]],
  "exam-elementary-23": [["src-elementary",131,140]],
  "exam-elementary-24": [["src-elementary",141,150]],
  "exam-elementary-25": [["src-elementary",151,160]],
  "exam-elementary-26": [["src-elementary",161,170]],
  "exam-elementary-27": [["src-elementary",171,180]],
  "exam-elementary-28": [["src-elementary",181,190]],
  "exam-elementary-29": [["src-elementary",191,200]],
  "exam-elementary-30": [["src-elementary",201,210]],
  "exam-elementary-31": [["src-elementary",211,220]],
  "exam-elementary-32": [["src-elementary",221,230]],
  "exam-elementary-33": [["src-elementary",231,240]],
  "exam-elementary-34": [["src-elementary",241,250]],
  "exam-elementary-35": [["src-elementary",251,260]],
  "exam-elementary-36": [["src-elementary",261,270]],
  "exam-elementary-37": [["src-elementary",271,280]],
  "exam-elementary-38": [["src-elementary",281,290]],
  "exam-elementary-39": [["src-elementary",291,300]],
};

export function openedBefore(exam: string): string[] {
  return (OPENED[exam] || []).flatMap((part) =>
    typeof part === "string" ? [part] : Array.from({ length: part[2] - part[1] + 1 }, (_, i) => `${part[0]}-${part[1] + i}`),
  );
}
