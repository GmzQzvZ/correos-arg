/**
 * Interaction Tracker - Sencillo seguimiento de clics y scroll
 * Descarga los datos con CTRL + SHIFT + D
 */
(function() {
    let startTime = Date.now();
    let maxScroll = 0;
    let clickData = [];

    // 1. Rastrear Clics
    document.addEventListener('click', function(e) {
        const target = e.target;
        
        // Buscamos el ID de la sección o contenedor más cercano para contextualizar
        const section = target.closest('section')?.id || 
                        target.closest('[id]')?.id || 
                        'general';

        const info = {
            seccion: section,
            element: target.tagName,
            id: target.id || 'sin-id',
            clase: target.className || 'sin-clase',
            texto: target.innerText ? target.innerText.substring(0, 20).trim() : 'sin-texto',
            timestamp: new Date().toLocaleTimeString()
        };
        clickData.push(info);
        saveLocally();
    });

    // 2. Rastrear Scroll
    window.addEventListener('scroll', function() {
        const h = document.documentElement;
        const b = document.body;
        const st = 'scrollTop';
        const sh = 'scrollHeight';
        const pct = (h[st] || b[st]) / ((h[sh] || b[sh]) - h.clientHeight) * 100;
        if (pct > maxScroll) maxScroll = Math.round(pct);
    });

    // Guardar en LocalStorage para no perder datos al recargar
    function saveLocally() {
        const data = {
            maxScroll: maxScroll + '%',
            tiempoSesion: Math.round((Date.now() - startTime) / 1000) + 's',
            clics: clickData
        };
        localStorage.setItem('web_interactions', JSON.stringify(data));
    }

    // 3. Función para DESCARGAR el archivo (CTRL + SHIFT + D)
    document.addEventListener('keydown', function(e) {
        if (e.ctrlKey && e.shiftKey && e.key === 'D') {
            downloadData();
        }
    });

    function downloadData() {
        saveLocally();
        const data = localStorage.getItem('web_interactions');
        if (!data) return alert('No hay datos registrados aún.');

        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        
        a.href = url;
        a.download = `interacciones_${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        alert('Reporte de interacciones descargado correctamente.');
    }

    console.log('Interaction Tracker activado. Presiona CTRL + SHIFT + D para descargar.');
})();
