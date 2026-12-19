// نصوص القراءة الخاصة بشهر ramadan
const RAMADAN_READINGS = {};
Object.keys(RAMADAN_READINGS).forEach((index) => {
  const section = DATA.ramadan.sections[Number(index)];
  if (section) section.reading = RAMADAN_READINGS[index];
});
