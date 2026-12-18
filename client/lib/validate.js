// Checks a form ourselves, so problems show as our notifications instead of the
// browser's own bubbles. The form needs `noValidate`.
import { toast } from 'sonner';

/** The box a person sees; dates and dropdowns keep their value in a hidden one. */
function fieldOf(element) {
  const box = element.closest('.space-y-1\\.5') ?? element.parentElement;
  const hidden =
    element.tagName === 'SELECT' || element.getAttribute('aria-hidden') === 'true';
  const shown = hidden
    ? box?.querySelector('[data-date-trigger], [role="combobox"]')
    : element;
  const label =
    element.labels?.[0]?.textContent ||
    box?.querySelector('label')?.textContent ||
    element.getAttribute('aria-label') ||
    element.placeholder ||
    element.name;
  return { shown: shown ?? element, label: label.trim() };
}

function problemWith(element, label) {
  const { validity } = element;
  if (validity.valueMissing) {
    if (element.type === 'checkbox') return `Tick “${label}”`;
    const picked =
      element.tagName === 'SELECT' || element.getAttribute('aria-hidden') === 'true';
    return `${picked ? 'Choose' : 'Fill in'}: ${label}`;
  }
  if (validity.typeMismatch && element.type === 'email') {
    return `${label}: enter a valid email address`;
  }
  if (validity.tooShort) return `${label}: use at least ${element.minLength} characters`;
  return `${label}: ${element.validationMessage}`;
}

/** True when everything is filled in; otherwise says what is missing. */
export function checkForm(form) {
  for (const marked of form.querySelectorAll('[data-missing]')) {
    marked.removeAttribute('data-missing');
    marked.removeAttribute('aria-invalid');
  }
  const wrong = [...form.elements].filter((e) => e.willValidate && !e.validity.valid);
  if (!wrong.length) {
    toast.dismiss('form-check');
    return true;
  }
  const problems = wrong.map((element) => {
    const { shown, label } = fieldOf(element);
    shown.setAttribute('aria-invalid', 'true');
    shown.setAttribute('data-missing', '');
    // The mark goes as soon as the person starts putting it right.
    const clear = () => shown.removeAttribute('aria-invalid');
    shown.addEventListener('input', clear, { once: true });
    shown.addEventListener('click', clear, { once: true });
    return { shown, text: problemWith(element, label) };
  });
  problems[0].shown.focus();
  toast.error('Almost there', {
    id: 'form-check',
    description: problems.map((p) => p.text).join(' · '),
  });
  return false;
}
