/** Whether the balance is covered, remembered on this device */
export function isBalanceHidden() {
  try {
    return localStorage.getItem('balance') === 'hidden';
  } catch {
    return false;
  }
}

export function rememberBalanceHidden(hidden: boolean) {
  try {
    if (hidden) localStorage.setItem('balance', 'hidden');
    else localStorage.removeItem('balance');
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
}
