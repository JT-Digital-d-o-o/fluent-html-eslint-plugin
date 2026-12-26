// Which attribute setters an element really has, asked of the installed fluent-html: Video() has no
// .setLoading(), so a message must not name it.
const answers = new Map<string, boolean>();

/** False only when `element` is a fluent-html element whose tag lacks `setter`; anything unknown answers true. */
export function hasSetter(element: string, setter: string): boolean {
  const key = `${element}.${setter}`;
  let answer = answers.get(key);
  if (answer === undefined) answers.set(key, (answer = ask(element, setter)));
  return answer;
}

const elements = new Map<string, boolean>();

/** True when fluent-html exports an element of this name, which starts without classes. */
export function isElement(name: string): boolean {
  let answer = elements.get(name);
  if (answer === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const fluent = require("fluent-html");
      answer = fluent[name]() instanceof fluent.Tag;
    } catch {
      answer = false;
    }
    elements.set(name, answer);
  }
  return answer;
}

function ask(element: string, setter: string): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fluent = require("fluent-html");
    const tag = fluent[element]();
    return !(tag instanceof fluent.Tag) || typeof tag[setter] === "function";
  } catch {
    return true;
  }
}
