document.addEventListener("DOMContentLoaded", () => {
  const types = [...document.querySelectorAll("[data-kind]")];
  const hidden = document.getElementById("serviceKind");
  const category = document.getElementById("serviceCategory");
  const title = document.getElementById("serviceFormTitle");
  const specs = document.querySelector("#specsLabel textarea");
  const sizeLabel = document.getElementById("projectSizeLabel");
  const budgetLabel = document.getElementById("budgetLabel");
  const categoryOptions = {
    finishing: ["تشطيب شقة","تشطيب فيلا","ديكور وتصميم داخلي","مقاولات وبناء","كهرباء","سباكة","نقاشة ودهانات","ألوميتال ونجارة","صيانة","خدمات ومواد بناء أخرى"],
    developer: ["مطور مشروع سكني","مطور مشروع تجاري","مطور مشروع إداري","مشروع استثماري","مشروع تحت الإنشاء","وحدة جاهزة من مطور"],
    company: ["شركة تشطيبات","شركة مقاولات","شركة هندسية","شركة عقارية","شركة إدارة أملاك","شركة خدمات عقارية","تخصص آخر"]
  };
  const copy = {
    finishing: {title:"اكتب مواصفات الخدمة",placeholder:"اكتب مساحة العقار، مستوى التشطيب، الخامات، الأعمال المطلوبة وأي تفاصيل تساعدنا نطلب عرض سعر مبدئي..."},
    developer: {title:"اكتب مواصفات المشروع أو الوحدة",placeholder:"حدد نوع المشروع أو الوحدة، المساحة المطلوبة، المنطقة، حالة المشروع، نظام السداد وأي مواصفات مهمة..."},
    company: {title:"حدد الشركة والتخصص المطلوب",placeholder:"اكتب نشاط الشركة المطلوبة، الخبرة أو الأعمال التي تبحث عنها، المنطقة وأي شروط أو مواصفات..."}
  };
  function choose(kind) {
    hidden.value = kind;
    types.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
    category.innerHTML = categoryOptions[kind].map(v => '<option value="' + v + '">' + v + '</option>').join("");
    title.textContent = copy[kind].title;
    specs.placeholder = copy[kind].placeholder;
    sizeLabel.hidden = kind === "company";
    budgetLabel.firstChild.textContent = kind === "developer" ? "حدود الميزانية أو نظام السداد (اختياري)" : "الميزانية المتوقعة (اختياري)";
  }
  types.forEach(b => b.addEventListener("click", () => choose(b.dataset.kind)));
  choose("finishing");
});