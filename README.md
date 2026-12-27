Merhaba GitHub!
İkinci satırı ekledim.<h1>Merhaba! Bu benim ilk canli web sitem.</h1>
<p>GitHub uzerinden yayinlandi.</p>

<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CivicGuard UK - Smart Housing & Council Triage Demo</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f0f4f8; margin: 0; padding: 20px; color: #1e293b; }
        .header { background: #0f172a; color: white; padding: 20px; border-radius: 10px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
        .container { display: grid; grid-template-columns: 1fr 1.4fr; gap: 20px; max-width: 1200px; margin: auto; }
        .card { background: white; padding: 20px; border-radius: 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.05); }
        h2 { margin-top: 0; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; font-size: 1.2rem; }
        label { display: block; margin: 12px 0 5px; font-weight: 600; font-size: 0.9rem; }
        input, select, textarea { width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; }
        button { background: #2563eb; color: white; border: none; padding: 12px 20px; border-radius: 6px; font-weight: bold; cursor: pointer; width: 100%; margin-top: 15px; font-size: 1rem; }
        button:hover { background: #1d4ed8; }
        .ticket { border-left: 6px solid #cbd5e1; background: #f8fafc; padding: 15px; border-radius: 6px; margin-bottom: 12px; display: flex; gap: 15px; align-items: center; }
        .ticket img { width: 80px; height: 80px; object-fit: cover; border-radius: 6px; border: 1px solid #cbd5e1; }
        .badge { padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold; text-transform: uppercase; }
        .urgent-3 { border-left-color: #dc2626; background: #fef2f2; }
        .badge-3 { background: #dc2626; color: white; }
        .urgent-2 { border-left-color: #f59e0b; background: #fffbeb; }
        .badge-2 { background: #f59e0b; color: white; }
        .urgent-1 { border-left-color: #10b981; background: #ecfdf5; }
        .badge-1 { background: #10b981; color: white; }
        .status-tag { font-size: 0.75rem; color: #2563eb; font-weight: 600; margin-top: 5px; display: inline-block; }
        @media (max-width: 768px) { .container { grid-template-columns: 1fr; } }
    </style>
</head>
<body>

<div class="header">
    <div>
        <h1 style="margin:0; font-size:1.5rem;">🛡️ CivicGuard UK</h1>
        <small>Automated Tenant Fault Triage & Council Integration System (Live Demo)</small>
    </div>
    <span style="background:#10b981; padding:5px 12px; border-radius:20px; font-size:0.85rem;">● Council API Connected</span>
</div>

<div class="container">
    <!-- SOL PANEL: KIRACI BILDIRIM EKRANI -->
    <div class="card">
        <h2>📱 1. Tenant Fault Report (Kiracı Ekranı)</h2>
        <label>Tenant Name / Flat No (Kiracı / Daire)</label>
        <input type="text" id="tenantName" placeholder="e.g. Sarah Jenkins - Flat 4B" required>

        <label>Issue Category (Arıza Türü - Otomatik Aciliyet Analizi)</label>
        <select id="issueCategory">
            <option value="3">Gas Leak / Severe Water Flood / Electrical Hazard (Kritik - Acil)</option>
            <option value="2">Broken Heating / Damp & Mould / Structural Crack (Orta Öncelik)</option>
            <option value="1">Dripping Tap / Loose Door Handle / Cosmetic Issue (Düşük Öncelik)</option>
        </select>

        <label>Description (Arıza Açıklaması)</label>
        <textarea id="issueDesc" rows="3" placeholder="Describe the issue briefly..."></textarea>

        <label>Upload Fault Photo (Arıza Fotoğrafı Yükle)</label>
        <input type="file" id="issuePhoto" accept="image/*">

        <button onclick="submitReport()">Submit to CivicGuard System →</button>
    </div>

    <!-- SAG PANEL: BELEDIYE SISTEMI OTOMATIK SIRALAMA -->
    <div class="card">
        <h2>🏛️ 2. Council Triage Queue (Belediye Sistemi - Aciliyet Sıralı)</h2>
        <p style="font-size:0.85rem; color:#64748b; margin-top:-5px;">Incoming reports are automatically ranked by severity and synced to local council maintenance.</p>
        <div id="ticketList"></div>
    </div>
</div>

<script>
    let reports = [
        {
            id: "CG-1042",
            tenant: "David Miller - 12 High St, Colchester",
            categoryText: "Severe Water Leak / Ceiling Collapse Risk",
            priority: 3,
            desc: "Water leaking heavily through kitchen ceiling near light fixture.",
            img: "https://unsplash.com",
            status: "Synced to Council Emergency Dispatch (API #9921)"
        },
        {
            id: "CG-1041",
            tenant: "Emma Clarke - Flat 2, North Hill",
            categoryText: "Black Mould & Heating Failure",
            priority: 2,
            desc: "Boiler not firing up and damp spreading in bedroom wall.",
            img: "https://unsplash.com",
            status: "Queued for Council Housing Officer Review"
        }
    ];

    function renderReports() {
        const list = document.getElementById("ticketList");
        list.innerHTML = "";
        // Aciliyet puanina gore (3 -> 2 -> 1) otomatik sirala
        reports.sort((a, b) => b.priority - a.priority);

        reports.forEach(r => {
            const badgeLabel = r.priority === 3 ? "CRITICAL (P1)" : (r.priority === 2 ? "HIGH / MEDIUM (P2)" : "ROUTINE (P3)");
            list.innerHTML += `
                <div class="ticket urgent-${r.priority}">
                    <img src="${r.img}" alt="Fault Photo">
                    <div style="flex:1;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <strong>${r.id} - ${r.tenant}</strong>
                            <span class="badge badge-${r.priority}">${badgeLabel}</span>
                        </div>
                        <div style="font-weight:600; font-size:0.9rem; margin:4px 0;">${r.categoryText}</div>
                        <div style="font-size:0.85rem; color:#475569;">${r.desc}</div>
                        <span class="status-tag">✓ ${r.status}</span>
                    </div>
                </div>
            `;
        });
    }

    function submitReport() {
        const tenant = document.getElementById("tenantName").value || "Anonymous Tenant - Unit 7";
        const select = document.getElementById("issueCategory");
        const priority = parseInt(select.value);
        const categoryText = select.options[select.selectedIndex].text.split("(")[0].trim();
        const desc = document.getElementById("issueDesc").value || "Photo evidence attached by tenant.";
        const photoInput = document.getElementById("issuePhoto");

        const addTicket = (imgUrl) => {
            reports.push({
                id: "CG-" + Math.floor(1043 + Math.random() * 900),
                tenant: tenant,
                categoryText: categoryText,
                priority: priority,
                desc: desc,
                img: imgUrl,
                status: priority === 3 ? "URGENT: Auto-Dispatched to Council Rapid Response" : "Synced to Council Maintenance Portal"
            });
            renderReports();
            document.getElementById("tenantName").value = "";
            document.getElementById("issueDesc").value = "";
            photoInput.value = "";
        };

        if (photoInput.files && photoInput.files[0]) {
            const reader = new FileReader();
            reader.onload = function(e) { addTicket(e.target.result); };
            reader.readAsDataURL(photoInput.files[0]);
        } else {
            addTicket("https://unsplash.com");
        }
    }

    renderReports();
</script>

</body>
</html>
