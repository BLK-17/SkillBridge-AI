// Browser storage is optional: denied access or a full quota must not turn a
// server-confirmed interview operation into a failure.
export function createSafeInterviewStorage(getStorage) {
  return {
    getItem(key) {
      try {
        const value = getStorage()?.getItem(key);
        return typeof value === 'string' ? value : null;
      } catch { return null; }
    },
    setItem(key, value) {
      try {
        const storage = getStorage();
        if (!storage) return false;
        storage.setItem(key, String(value));
        return true;
      } catch { return false; }
    },
    removeItem(key) {
      try {
        const storage = getStorage();
        if (!storage) return false;
        storage.removeItem(key);
        return true;
      } catch { return false; }
    }
  };
}

export const interviewStorage = {
  local: createSafeInterviewStorage(() => globalThis.localStorage),
  session: createSafeInterviewStorage(() => globalThis.sessionStorage)
};
