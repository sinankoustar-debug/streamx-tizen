/* One route for TV OK and pointer activation, independent of production router. */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) { module.exports = factory(); }
    else { root.PlayerLabRemote = factory(); }
}(this, function () {
    'use strict';
    function create(doc, activate, back, now) {
        var clock = now || Date.now, held = false, lastDown = -Infinity, lastOK = -Infinity;
        var origin = null, pointerTarget = null, pointerAt = -Infinity;
        function buttons() {
            var nodes = doc.querySelectorAll('button[data-action]'), result = [], i;
            for (i = 0; i < nodes.length; i += 1) { if (!nodes[i].disabled && nodes[i].offsetWidth > 0) { result.push(nodes[i]); } }
            return result;
        }
        function target(node) {
            while (node && node !== doc) { if (node.getAttribute && node.getAttribute('data-action')) { return node; } node = node.parentNode; }
            return null;
        }
        function keydown(event) {
            var key = event.keyCode, time = clock(), list, index;
            if (key === 13) {
                event.preventDefault(); event.stopPropagation();
                if (event.repeat || (held && time - lastDown < 900)) { lastDown = time; lastOK = time; return; }
                held = true; lastDown = time; lastOK = time; origin = target(doc.activeElement);
                if (origin && !origin.disabled) { activate(origin.getAttribute('data-action')); }
            } else if (key >= 37 && key <= 40) {
                event.preventDefault(); list = buttons(); index = list.indexOf(doc.activeElement);
                if (list.length) { list[Math.max(0, Math.min(list.length - 1, index + (key === 37 || key === 38 ? -1 : 1)))].focus(); }
            } else if (key === 10009 || key === 27) { event.preventDefault(); back(); }
        }
        function keyup(event) { if (event.keyCode === 13) { event.preventDefault(); held = false; lastOK = clock(); } }
        function mousedown(event) { pointerTarget = target(event.target); pointerAt = clock(); }
        function click(event) {
            var button = target(event.target);
            if (!button) { return; }
            event.preventDefault(); event.stopPropagation();
            /* Keyboard/native detail=0 may target a NEW focused button. Never use
               that target to reinterpret the same physical OK gesture. */
            var pointer = event.detail > 0 && pointerTarget === button && clock() - pointerAt < 500;
            pointerTarget = null;
            if (!pointer && (held || clock() - lastOK < 900)) { return; }
            if (!button.disabled) { button.focus(); activate(button.getAttribute('data-action')); }
        }
        doc.addEventListener('keydown', keydown, true); doc.addEventListener('keyup', keyup, true); doc.addEventListener('click', click, true); doc.addEventListener('mousedown', mousedown, true);
        return { destroy: function () {
            doc.removeEventListener('keydown', keydown, true); doc.removeEventListener('keyup', keyup, true); doc.removeEventListener('click', click, true);
            doc.removeEventListener('mousedown', mousedown, true);
        } };
    }
    return { create: create };
}));
