/*
 * TableRenderer - An ES5 table component with optional Select2 and Datepicker.
 *
 * Features: dynamic columns, dynamic search form, server-side search/sort,
 * pagination, page size change, statistics, loading/empty states, toast
 * notifications, custom cell renderers, event callbacks and responsiveness.
 *
 * Compatibility: ES5 syntax for modern browsers.
 *
 * =====================================================================
 * GLOBALS EXPORTED
 * =====================================================================
 *   window.TableRenderer   - component constructor + static helpers
 *   window.Toast           - toast notifier (success/error/info/warning)
 *   window.Loading         - full-page loading overlay (show/hide)
 *   window.showLoading(delay?) - shorthand for Loading.show(delay?)
 *                            không tham số = hiện ngay; delay (ms) = chỉ hiện
 *                            nếu hideLoading() chưa được gọi sau delay ms
 *   window.hideLoading()   - shorthand for Loading.hide()
 *
 * =====================================================================
 * QUICK START
 * =====================================================================
 *   // Inline config
 *   var table = new TableRenderer(optionsObject);
 *
 *   // Config loaded from DB/JSON (functions resolved from a runtime registry)
 *   var table = TableRenderer.fromConfig(jsonConfig, runtime);
 *
 * =====================================================================
 * CONFIG OBJECT
 * =====================================================================
 *   containerId      {string}  id của DOM element chứa table (bắt buộc)
 *   header           {string|{title,description}}  tiêu đề component
 *   pageSize         {number}  số dòng mỗi trang (mặc định 10)
 *   pageSizeOptions  {number[]} danh sách page size (mặc định [10,20,50,100])
 *   loading          {object} loading khi table tự load (search, phân trang,
 *                    đổi page size, sort, reload):
 *                    {
 *                      progressBar: true | false,  // mặc định false
 *                      delay:       <ms>           // mặc định 0
 *                    }
 *                    - progressBar: bật/tắt thanh tiến trình ở mép trên bảng.
 *                      false thì bỏ qua delay, không hiện loading nào.
 *                    - delay: chỉ hiện thanh nếu API chưa trả về sau chừng đó
 *                      (vd 300); API nhanh hơn thì không hiện gì. 0 = hiện ngay.
 *                    Request chậm thì mờ bảng + spinner trong bảng.
 *                    Table KHÔNG dùng overlay toàn trang (Loading) khi load.
 *                    Đổi lúc runtime: table.loadingConfig.delay = 300.
 *                    getAllData() (export) vẫn hiện overlay toàn trang.
 *   exportTimeout    {number} ms tối đa chờ getAllData(); quá hạn thì callback
 *                    nhận error, overlay tắt. 0 (mặc định) = không giới hạn.
 *   sort             {{field,type}} sort khởi tạo; type = "ASC"|"DESC"
 *   columns          {Column[]}      định nghĩa cột (xem bên dưới)
 *   searchFields     {SearchField[]} định nghĩa form tìm kiếm
 *   buttons          {Button[]}      toolbar actions (góc trên phải)
 *   searchFunction   {function(request, callback)} nguồn dữ liệu server-side
 *   select2Options         {object} option Select2 dùng chung cho search select
 *   pageSizeSelect2Options {object} option Select2 cho page-size select
 *   datepickerOptions      {object} option jQuery UI Datepicker dùng chung
 *   onRowClick       {function(row, index)}
 *   onDataLoaded     {function(response)}
 *   onSearchChanged  {function(filters)}
 *
 * ---------------------------------------------------------------------
 * Column
 * ---------------------------------------------------------------------
 *   field     {string}  khoá dữ liệu trong row
 *   title     {string}  tiêu đề cột
 *   sortable  {boolean} cho phép sort server-side
 *   width / minWidth / maxWidth {number|string} kích thước (number = px)
 *   align     {"left"|"center"|"right"}  căn nội dung th/td (kể cả link/
 *             action). Mặc định: column thường "left", type "actions" "center"
 *   separator {boolean} border trái phân cách cột. Mặc định true với type
 *             "actions", false với column thường
 *   className {string}  class thêm vào th/td
 *   render    {function(value, row, index) : htmlString}  renderer tuỳ biến
 *             Khi load từ DB dùng "renderer": "<tên>" (runtime.renderers)
 *   type      {"actions"} cột chứa action buttons/links
 *   actions   {Action[]}  danh sách action (khi type = "actions")
 *
 * ---------------------------------------------------------------------
 * Action  (row action trong column type "actions")
 * ---------------------------------------------------------------------
 *   text       {string|function(row,index)}  nhãn text
 *   textField  {string}  lấy nhãn từ row[textField]
 *   iconClass  {string}  render dạng icon (vd "fas fa-eye")
 *   label      {string}  nhãn ẩn cho screen reader khi dùng icon
 *   variant    {"info"|"success"|"warning"|"danger"}  màu button
 *   title      {string}  tooltip
 *   href       {string|function(row,index)}  mặc định "#" (preventDefault)
 *   target     {string}  target của link
 *   className  {string}  class thêm (vd "tr-transaction-link")
 *   visible    {function(row,index):boolean}  ẩn/hiện action
 *   disabled   {boolean|function(row,index)|string|
 *               {field, equals}|{field, values:[...]}}  vô hiệu hoá động
 *               - string: tên field, truthy = disable
 *               - {field, equals}: disable khi row[field] === equals
 *               - {field, values}: disable khi row[field] thuộc values
 *   onClick    {function(row, index, event)}
 *   Khi load từ DB dùng tên trong runtime.handlers:
 *               "handler", "visibleHandler", "hrefHandler", "disabledHandler"
 *
 * ---------------------------------------------------------------------
 * SearchField
 * ---------------------------------------------------------------------
 *   name        {string}  khoá filter trong request.filters
 *   label       {string}  nhãn field
 *   type        {"text"|"select"|"date"|"daterange"}
 *   width       {number|string}  độ rộng field
 *   placeholder {string}
 *   options     {{value,label}[]}  cho type "select"
 *   multiple    {boolean}  select nhiều giá trị (Select2 multiple)
 *   select2Options {object}  option Select2 riêng cho field
 *   datepickerOptions {object}  option Datepicker riêng cho field
 *   fromPlaceholder / toPlaceholder {string}  cho type "daterange"
 *   optionsProvider {string}  tên function trong runtime.optionsProviders;
 *               function(field, setOptions) — trả về array (sync) HOẶC gọi
 *               setOptions(array) sau khi fetch xong (async).
 *   dependsOn   {string|string[]}  field này phụ thuộc field khác (cascading).
 *               Khi field cha đổi: xoá lựa chọn của field con, gọi lại
 *               optionsProvider với context.values = { <cha>: giá trị }.
 *               Field con bị disable tới khi field cha có giá trị.
 *               optionsProvider có chữ ký đầy đủ:
 *               function(field, setOptions, context) — context =
 *               { values: {cha: giá trị}, filters: {...}, table }; trả về
 *               array (sync), Promise (vd $.ajax / fetch), hoặc gọi
 *               setOptions(array) (async).
 *   dependsOnRequired {boolean} mặc định true. false = vẫn nạp options dù
 *               field cha đang trống.
 *   valueFormatter  {string}  tên function trong runtime.handlers;
 *               function(value, field) — format giá trị trước khi đưa vào
 *               request.filters (vd multi-select -> chuỗi).
 *   joinWith    {string|true}  cách nhanh để join array thành chuỗi khi
 *               collect filter; true => ",".
 *
 * ---------------------------------------------------------------------
 * Button  (toolbar, góc trên phải)
 * ---------------------------------------------------------------------
 *   type      {"dropdown"}  nhóm nhiều action vào menu icon
 *   iconClass {string}      icon cho trigger / từng menu item
 *   title     {string}
 *   text      {string}      nhãn menu item
 *   className {string}
 *   onClick / handler  {function(tableInstance, button, event)}
 *   actions   {Button[]}    menu items (khi type = "dropdown")
 *
 * =====================================================================
 * RUNTIME  (tham số thứ 2 của TableRenderer.fromConfig)
 * =====================================================================
 *   containerId      {string}
 *   searchFunction   {function(request, callback)}  BẮT BUỘC
 *   renderers        {Object<string, function>}  cho column.renderer
 *   handlers         {Object<string, function>}  cho action/button/event/
 *                                                 valueFormatter
 *   optionsProviders {Object<string, function>}  cho searchField.optionsProvider
 *   callbacks        {Object<string, function>}  override event callbacks
 *
 * =====================================================================
 * SEARCH REQUEST  (đối số truyền vào searchFunction)
 * =====================================================================
 *   {
 *     page:     {number},
 *     pageSize: {number},
 *     sort:     { field: string|null, type: "ASC"|"DESC"|null },
 *     filters:  { <fieldName>: value, ... }
 *   }
 *   callback(response) với response:
 *   { total:number, page:number, pageSize:number, data:Array }
 *   Khi lỗi: callback(null, error) hoặc callback({ error: ... }). Luôn gọi
 *   callback kể cả khi lỗi để table tắt loading.
 *
 * =====================================================================
 * PUBLIC METHODS
 * =====================================================================
 *   reload()                 load lại giữ nguyên state
 *   search()                 thu thập form, về page 1, load
 *   resetFilter()            xoá form, về page 1, load
 *   gotoPage(page)
 *   setPageSize(size)        đổi page size, về page 1
 *   setSort({field,type})
 *   getSearchModel()         trả về request hiện tại
 *   setSearchModel(model)    gán state + đồng bộ form
 *   getAllData(callback)     lấy toàn bộ dữ liệu theo filter/sort đã search.
 *                            callback(data, response, error); overlay tắt sau
 *                            khi callback xong (chờ nếu callback trả Promise)
 *   setFieldOptions(name, options)  cập nhật options của 1 select field
 *
 * =====================================================================
 * STATIC
 * =====================================================================
 *   TableRenderer.fromConfig(config, runtime)
 *   TableRenderer.showLoading() / TableRenderer.hideLoading()
 */
(function (global) {
    "use strict";

    /* ----------------------------- Helpers ----------------------------- */

    function isFunction(fn) {
        return typeof fn === "function";
    }

    function isArray(value) {
        return Object.prototype.toString.call(value) === "[object Array]";
    }

    /* Shallow clone of a plain object. */
    function cloneObject(obj) {
        var out = {};
        var key;
        for (key in obj) {
            if (obj.hasOwnProperty(key)) {
                out[key] = obj[key];
            }
        }
        return out;
    }

    /* Escape a value for safe insertion as text into HTML. */
    function escapeHtml(value) {
        if (value === null || typeof value === "undefined") {
            return "";
        }
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    /* Event binding for modern browsers. */
    function on(element, eventName, handler) {
        element.addEventListener(eventName, handler, false);
    }

    function toCssSize(value) {
        if (value === null || typeof value === "undefined" || value === "") {
            return "";
        }
        return typeof value === "number" ? value + "px" : String(value);
    }

    /* Layout classes cho th/td:
       - align: "left" | "center" | "right" → tr-align-*
         Mặc định: column thường căn trái, column type "actions" căn giữa.
       - separator: true → border trái phân cách (mặc định true với
         column "actions", false với column thường). */
    function columnLayoutClass(column) {
        var isAction = column.type === "actions";
        var align = column.align || (isAction ? "center" : "left");
        if (align !== "left" && align !== "center" && align !== "right") {
            align = "left";
        }
        var separator = typeof column.separator === "boolean"
            ? column.separator
            : isAction;
        return " tr-align-" + align + (separator ? " tr-col-separator" : "");
    }

    function applyColumnSize(element, column) {
        var width = toCssSize(column.width);
        var minWidth = toCssSize(column.minWidth);
        var maxWidth = toCssSize(column.maxWidth);

        if (width) {
            element.style.width = width;
        }
        if (minWidth) {
            element.style.minWidth = minWidth;
        }
        if (maxWidth) {
            element.style.maxWidth = maxWidth;
        }
    }

    /* ------------------------- Toast notifications ------------------------- */

    var Toast = (function () {
        var containers = {};
        var iconClasses = {
            success: "fas fa-check-circle",
            error: "fas fa-times-circle",
            info: "fas fa-info-circle",
            warning: "fas fa-exclamation-triangle"
        };

        function mergeOptions(custom) {
            var options = {
                duration: 3500,
                closeButton: true,
                position: "top-right",
                onClick: null
            };
            var key;
            for (key in Toast.options) {
                if (Toast.options.hasOwnProperty(key)) {
                    options[key] = Toast.options[key];
                }
            }
            custom = custom || {};
            for (key in custom) {
                if (custom.hasOwnProperty(key)) {
                    options[key] = custom[key];
                }
            }
            return options;
        }

        function getContainer(position) {
            position = position || "top-right";
            if (containers[position] && containers[position].parentNode) {
                return containers[position];
            }
            var container = document.createElement("div");
            container.className = "tr-toast-container tr-toast-" + position;
            container.setAttribute("aria-live", "polite");
            container.setAttribute("aria-atomic", "false");
            document.body.appendChild(container);
            containers[position] = container;
            return container;
        }

        function show(type, message, title, customOptions) {
            type = iconClasses[type] ? type : "info";
            if (title && typeof title === "object") {
                customOptions = title;
                title = "";
            }
            var options = mergeOptions(customOptions);
            var container = getContainer(options.position);
            var toast = document.createElement("div");
            toast.className = "tr-toast tr-toast-" + type;
            toast.setAttribute("role", type === "error" ? "alert" : "status");

            var iconWrap = document.createElement("span");
            iconWrap.className = "tr-toast-icon";
            iconWrap.setAttribute("aria-hidden", "true");
            var icon = document.createElement("i");
            icon.className = iconClasses[type];
            iconWrap.appendChild(icon);
            toast.appendChild(iconWrap);

            var content = document.createElement("span");
            content.className = "tr-toast-content";
            if (title) {
                var titleElement = document.createElement("strong");
                titleElement.className = "tr-toast-title";
                titleElement.appendChild(document.createTextNode(String(title)));
                content.appendChild(titleElement);
            }
            var messageElement = document.createElement("span");
            messageElement.className = "tr-toast-message";
            messageElement.appendChild(
                document.createTextNode(
                    message === null || typeof message === "undefined"
                        ? ""
                        : String(message)
                )
            );
            content.appendChild(messageElement);
            toast.appendChild(content);

            var dismissed = false;
            function dismiss() {
                if (dismissed) {
                    return;
                }
                dismissed = true;
                toast.className += " tr-toast-hide";
                global.setTimeout(function () {
                    if (toast.parentNode) {
                        toast.parentNode.removeChild(toast);
                    }
                }, 200);
            }

            if (options.closeButton) {
                var closeButton = document.createElement("button");
                closeButton.type = "button";
                closeButton.className = "tr-toast-close";
                closeButton.title = "Close";
                closeButton.setAttribute("aria-label", "Close notification");
                var closeIcon = document.createElement("i");
                closeIcon.className = "fas fa-times";
                closeIcon.setAttribute("aria-hidden", "true");
                closeButton.appendChild(closeIcon);
                on(closeButton, "click", function (event) {
                    event.stopPropagation();
                    dismiss();
                });
                toast.appendChild(closeButton);
            }

            if (options.duration > 0) {
                var progress = document.createElement("span");
                progress.className = "tr-toast-progress";
                progress.style.animationDuration = options.duration + "ms";
                toast.appendChild(progress);
                global.setTimeout(dismiss, options.duration);
            }

            if (isFunction(options.onClick)) {
                on(toast, "click", function (event) {
                    options.onClick(toast, event);
                });
            }

            container.appendChild(toast);
            return toast;
        }

        return {
            options: {},
            show: show,
            success: function (message, title, options) {
                return show("success", message, title, options);
            },
            error: function (message, title, options) {
                return show("error", message, title, options);
            },
            info: function (message, title, options) {
                return show("info", message, title, options);
            },
            warning: function (message, title, options) {
                return show("warning", message, title, options);
            },
            clear: function () {
                var position;
                for (position in containers) {
                    if (containers.hasOwnProperty(position)) {
                        containers[position].innerHTML = "";
                    }
                }
            }
        };
    })();

    /* ------------------------- Constructor ------------------------- */

    function TableRenderer(options) {
        options = options || {};

        this.options = options;
        this.container = document.getElementById(options.containerId);
        if (!this.container) {
            throw new Error(
                "TableRenderer: container '" + options.containerId + "' not found."
            );
        }

        this.columns = options.columns || [];
        this.header = options.header || null;
        this.searchFields = options.searchFields || [];
        this.searchFunction = options.searchFunction;
        this.buttons = options.buttons || [];
        this.select2Options = options.select2Options || {};
        this.pageSizeSelect2Options = options.pageSizeSelect2Options || {};
        this.datepickerOptions = options.datepickerOptions || {};

        this.pageSizeOptions = options.pageSizeOptions || [10, 20, 50, 100];

        /* Callbacks */
        this.onRowClick = options.onRowClick;
        this.onDataLoaded = options.onDataLoaded;
        this.onSearchChanged = options.onSearchChanged;

        /* Internal state */
        this.state = {
            page: 1,
            pageSize: options.pageSize || this.pageSizeOptions[0] || 20,
            total: 0,
            sort: {
                field: options.sort && options.sort.field ? options.sort.field : null,
                type: options.sort && options.sort.type ? options.sort.type : null
            },
            filters: {}
        };

        this.currentData = [];
        this.loading = false;

        /* 
            Cấu hình loading khi search / phân trang / sort / reload.
            options.loading = { progressBar: true|false, delay: ms }.
        */
        var loadingOpt = options.loading || {};
        var delay = Number(loadingOpt.delay || 0);
        this.loadingConfig = {
            progressBar: loadingOpt.progressBar == true,
            delay: delay > 0 ? delay : 0
        };

        /* 
            Thời gian tối đa (ms) chờ getAllData() trả về; 0 = không giới hạn.
            Quá hạn thì gọi callback với error để tắt overlay, mở lại nút.
        */
        var exportTimeout = Number(options.exportTimeout || 0);
        this.exportTimeout = exportTimeout > 0 ? exportTimeout : 0;

        /* DOM references, filled in by _buildSkeleton. */
        this.dom = {};

        this._buildSkeleton();
        this.reload();
    }

    /* ------------------------- DOM skeleton ------------------------- */

    TableRenderer.prototype._buildSkeleton = function () {
        var self = this;

        this.container.className += (this.container.className ? " " : "") + "tr-root";
        this.container.innerHTML = "";
        this._renderComponentHeader();

        /* Search form */
        var searchForm = document.createElement("form");
        searchForm.className = "tr-search-form";
        on(searchForm, "submit", function (e) {
            if (e.preventDefault) {
                e.preventDefault();
            }
            self.state.page = 1;
            self.search();
            return false;
        });
        this._renderSearchFields(searchForm);
        this.container.appendChild(searchForm);
        this.dom.searchForm = searchForm;
        this._initSelect2();
        this._initDatepickers();
        this._bindDependentFields();
        this._loadFieldOptions();

        /* Top toolbar: statistic on the left, action buttons on the right. */
        var toolbar = document.createElement("div");
        toolbar.className = "tr-toolbar";

        var statistic = document.createElement("div");
        statistic.className = "tr-statistic";
        toolbar.appendChild(statistic);
        this.dom.statistic = statistic;

        var toolbarActions = document.createElement("div");
        toolbarActions.className = "tr-toolbar-actions";
        this._renderToolbarButtons(toolbarActions);
        toolbar.appendChild(toolbarActions);
        this.dom.toolbarActions = toolbarActions;

        this.container.appendChild(toolbar);

        /* Table wrapper (for responsive horizontal scroll) */
        var tableWrap = document.createElement("div");
        tableWrap.className = "tr-table-wrap";

        var table = document.createElement("table");
        table.className = "tr-table";

        var thead = document.createElement("thead");
        var tbody = document.createElement("tbody");
        table.appendChild(thead);
        table.appendChild(tbody);
        tableWrap.appendChild(table);

        this.container.appendChild(tableWrap);

        this.dom.tableWrap = tableWrap;
        this.dom.thead = thead;
        this.dom.tbody = tbody;

        /* Bottom footer: page size on the left, pagination on the right. */
        var footer = document.createElement("div");
        footer.className = "tr-footer";

        var pageSizeWrap = document.createElement("div");
        pageSizeWrap.className = "tr-pagesize";
        pageSizeWrap.appendChild(document.createTextNode("Show "));

        var pageSizeSelect = document.createElement("select");
        pageSizeSelect.className = "tr-pagesize-select tr-pagesize-select2";
        var i;
        for (i = 0; i < this.pageSizeOptions.length; i++) {
            var opt = document.createElement("option");
            opt.value = String(this.pageSizeOptions[i]);
            opt.appendChild(document.createTextNode(String(this.pageSizeOptions[i])));
            if (this.pageSizeOptions[i] === this.state.pageSize) {
                opt.selected = true;
            }
            pageSizeSelect.appendChild(opt);
        }
        /* Native change event fires when Select2 is NOT used (fallback).
           jQuery change is bound after Select2 init below to cover both paths. */
        pageSizeWrap.appendChild(pageSizeSelect);
        pageSizeWrap.appendChild(document.createTextNode(" entries"));
        footer.appendChild(pageSizeWrap);
        this.dom.pageSizeSelect = pageSizeSelect;

        var pagination = document.createElement("div");
        pagination.className = "tr-pagination";
        footer.appendChild(pagination);
        this.dom.pagination = pagination;

        this.container.appendChild(footer);

        /* Init Select2 for the page-size select, then bind change via jQuery so the
           handler fires whether the user interacts with native select or Select2. */
        this._initPageSizeSelect2();
        if (global.jQuery && isFunction(global.jQuery.fn.on)) {
            global.jQuery(pageSizeSelect).on("change", function () {
                self.setPageSize(parseInt(pageSizeSelect.value, 10));
            });
        } else {
            on(pageSizeSelect, "change", function () {
                self.setPageSize(parseInt(pageSizeSelect.value, 10));
            });
        }

        this._renderHeader();
    };

    TableRenderer.prototype._renderComponentHeader = function () {
        if (!this.header) {
            return;
        }

        var headerConfig = typeof this.header === "string"
            ? { title: this.header }
            : this.header;
        var header = document.createElement("div");
        header.className = "tr-component-header";

        if (headerConfig.title) {
            var title = document.createElement("h2");
            title.className = "tr-component-title";
            title.appendChild(document.createTextNode(headerConfig.title));
            header.appendChild(title);
        }
        if (headerConfig.description) {
            var description = document.createElement("p");
            description.className = "tr-component-description";
            description.appendChild(document.createTextNode(headerConfig.description));
            header.appendChild(description);
        }

        this.container.appendChild(header);
        this.dom.componentHeader = header;
    };

    TableRenderer.prototype._renderToolbarButtons = function (container) {
        var self = this;
        var i;

        for (i = 0; i < this.buttons.length; i++) {
            (function (buttonConfig) {
                if (buttonConfig.type === "dropdown") {
                    self._renderToolbarDropdown(container, buttonConfig);
                    return;
                }

                var button = document.createElement("button");
                button.type = "button";
                button.className = "tr-btn";
                if (buttonConfig.className) {
                    button.className += " " + buttonConfig.className;
                }
                if (buttonConfig.title) {
                    button.title = buttonConfig.title;
                }
                if (buttonConfig.iconClass) {
                    var icon = document.createElement("i");
                    icon.className = buttonConfig.iconClass + " tr-btn-icon";
                    icon.setAttribute("aria-hidden", "true");
                    button.appendChild(icon);
                }
                button.appendChild(
                    document.createTextNode(buttonConfig.text || buttonConfig.label || "Action")
                );
                if (isFunction(buttonConfig.onClick)) {
                    on(button, "click", function (event) {
                        buttonConfig.onClick(self, button, event || global.event);
                    });
                }
                container.appendChild(button);
            })(this.buttons[i]);
        }
    };

    TableRenderer.prototype._renderToolbarDropdown = function (container, config) {
        var self = this;
        var wrap = document.createElement("span");
        wrap.className = "tr-toolbar-dropdown";

        var trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "tr-toolbar-menu-trigger";
        trigger.title = config.title || "Actions";
        trigger.setAttribute("aria-haspopup", "true");
        trigger.setAttribute("aria-expanded", "false");

        var triggerIcon = document.createElement(config.iconClass ? "i" : "span");
        triggerIcon.className = "tr-toolbar-menu-trigger-icon";
        if (config.iconClass) {
            triggerIcon.className += " " + config.iconClass;
        }
        triggerIcon.setAttribute("aria-hidden", "true");
        if (!config.iconClass) {
            triggerIcon.appendChild(document.createTextNode(config.icon || "\u22ef"));
        }
        trigger.appendChild(triggerIcon);

        var triggerLabel = document.createElement("span");
        triggerLabel.className = "tr-visually-hidden";
        triggerLabel.appendChild(document.createTextNode(config.title || "Actions"));
        trigger.appendChild(triggerLabel);

        var menu = document.createElement("div");
        menu.className = "tr-toolbar-menu";
        menu.setAttribute("role", "menu");

        function setOpen(open) {
            wrap.className = "tr-toolbar-dropdown" + (open ? " tr-toolbar-dropdown-open" : "");
            trigger.setAttribute("aria-expanded", open ? "true" : "false");
        }

        on(trigger, "click", function (event) {
            event = event || global.event;
            if (event.stopPropagation) {
                event.stopPropagation();
            } else {
                event.cancelBubble = true;
            }
            setOpen(wrap.className.indexOf("tr-toolbar-dropdown-open") === -1);
        });

        var actions = config.actions || [];
        var i;
        for (i = 0; i < actions.length; i++) {
            (function (actionConfig) {
                if (isFunction(actionConfig.visible) && !actionConfig.visible(self)) {
                    return;
                }

                var item = document.createElement("button");
                item.type = "button";
                item.className = "tr-toolbar-menu-item";
                item.setAttribute("role", "menuitem");
                if (actionConfig.className) {
                    item.className += " " + actionConfig.className;
                }
                if (actionConfig.disabled === true) {
                    item.disabled = true;
                }

                if (actionConfig.icon || actionConfig.iconClass) {
                    var icon = document.createElement(actionConfig.iconClass ? "i" : "span");
                    icon.className = "tr-toolbar-menu-item-icon";
                    if (actionConfig.iconClass) {
                        icon.className += " " + actionConfig.iconClass;
                    }
                    icon.setAttribute("aria-hidden", "true");
                    if (!actionConfig.iconClass) {
                        icon.appendChild(document.createTextNode(actionConfig.icon));
                    }
                    item.appendChild(icon);
                }

                var label = document.createElement("span");
                label.className = "tr-toolbar-menu-item-label";
                label.appendChild(
                    document.createTextNode(actionConfig.text || actionConfig.label || "Action")
                );
                item.appendChild(label);

                on(item, "click", function (event) {
                    event = event || global.event;
                    if (event.stopPropagation) {
                        event.stopPropagation();
                    } else {
                        event.cancelBubble = true;
                    }
                    setOpen(false);
                    if (isFunction(actionConfig.onClick)) {
                        actionConfig.onClick(self, item, event);
                    }
                });
                menu.appendChild(item);
            })(actions[i]);
        }

        on(wrap, "keydown", function (event) {
            event = event || global.event;
            if ((event.which || event.keyCode) === 27) {
                setOpen(false);
                trigger.focus();
            }
        });
        on(document, "click", function () {
            setOpen(false);
        });

        wrap.appendChild(trigger);
        wrap.appendChild(menu);
        container.appendChild(wrap);
    };

    /* ------------------------- Search fields ------------------------- */

    TableRenderer.prototype._renderSearchFields = function (form) {
        var self = this;
        var i;

        if (!this.searchFields.length) {
            form.style.display = "none";
            return;
        }

        for (i = 0; i < this.searchFields.length; i++) {
            this._renderSearchField(form, this.searchFields[i]);
        }

        var actions = document.createElement("div");
        actions.className = "tr-search-actions";

        var searchBtn = document.createElement("button");
        searchBtn.type = "submit";
        searchBtn.className = "tr-btn tr-btn-primary tr-btn-search";
        var searchIcon = document.createElement("i");
        searchIcon.className = "fas fa-search tr-btn-icon";
        searchIcon.setAttribute("aria-hidden", "true");
        searchBtn.appendChild(searchIcon);
        searchBtn.appendChild(document.createTextNode("Tìm kiếm"));
        actions.appendChild(searchBtn);

        var resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "tr-btn tr-btn-reset";
        var resetIcon = document.createElement("i");
        resetIcon.className = "fas fa-sync-alt tr-btn-icon";
        resetIcon.setAttribute("aria-hidden", "true");
        resetBtn.appendChild(resetIcon);
        resetBtn.appendChild(document.createTextNode("Đặt lại"));
        on(resetBtn, "click", function () {
            self.resetFilter();
        });
        actions.appendChild(resetBtn);

        form.appendChild(actions);
    };

    TableRenderer.prototype._renderSearchField = function (form, field) {
        var wrap = document.createElement("div");
        wrap.className = "tr-field tr-field-" + (field.type || "text");
        if (field.width) {
            wrap.style.width = typeof field.width === "number"
                ? field.width + "px"
                : field.width;
        }

        var label = document.createElement("label");
        label.className = "tr-field-label";
        label.appendChild(document.createTextNode(field.label || field.name));
        wrap.appendChild(label);

        var type = field.type || "text";
        var input;

        if (type === "select") {
            input = document.createElement("select");
            input.className = "tr-input tr-select2";
            input.setAttribute("data-field", field.name);
            input.setAttribute("data-placeholder", field.placeholder || "Chọn...");
            input._trSelect2Options = field.select2Options || {};
            var isMultiple = field.multiple === true;
            input._trMultiple = isMultiple;
            if (isMultiple) {
                input.multiple = true;
                input.setAttribute("multiple", "multiple");
            }
            var options = field.options || [];
            /* A single-select needs an empty option so the placeholder shows;
               a multi-select must not have one. */
            if (!isMultiple) {
                var placeholder = document.createElement("option");
                placeholder.value = "";
                placeholder.appendChild(
                    document.createTextNode(field.placeholder || "Chọn...")
                );
                input.appendChild(placeholder);
            }
            var i;
            for (i = 0; i < options.length; i++) {
                var o = document.createElement("option");
                o.value = String(options[i].value);
                o.appendChild(document.createTextNode(options[i].label));
                input.appendChild(o);
            }
            wrap.appendChild(input);
        } else if (type === "daterange") {
            /* Two jQuery UI datepicker inputs: name_from and name_to. */
            var rangeWrap = document.createElement("div");
            rangeWrap.className = "tr-daterange";

            var from = document.createElement("input");
            from.type = "text";
            from.className = "tr-input tr-datepicker tr-datepicker-from";
            from.setAttribute("data-field", field.name + "_from");
            from.setAttribute("placeholder", field.fromPlaceholder || "From date");
            from._trDatepickerOptions = field.datepickerOptions || {};
            rangeWrap.appendChild(from);

            rangeWrap.appendChild(document.createTextNode(" - "));

            var to = document.createElement("input");
            to.type = "text";
            to.className = "tr-input tr-datepicker tr-datepicker-to";
            to.setAttribute("data-field", field.name + "_to");
            to.setAttribute("placeholder", field.toPlaceholder || "To date");
            to._trDatepickerOptions = field.datepickerOptions || {};
            rangeWrap.appendChild(to);

            wrap.appendChild(rangeWrap);
        } else {
            input = document.createElement("input");
            input.type = "text";
            input.className = type === "date"
                ? "tr-input tr-datepicker"
                : "tr-input";
            input.setAttribute("data-field", field.name);
            if (field.placeholder) {
                input.setAttribute("placeholder", field.placeholder);
            }
            if (type === "date") {
                input._trDatepickerOptions = field.datepickerOptions || {};
            }
            wrap.appendChild(input);
        }

        form.appendChild(wrap);
    };

    /* Enhance date and daterange fields with jQuery UI Datepicker. */
    TableRenderer.prototype._initDatepickers = function () {
        if (
            !global.jQuery ||
            !global.jQuery.fn ||
            !isFunction(global.jQuery.fn.datepicker) ||
            !this.dom.searchForm
        ) {
            return;
        }

        var self = this;
        var inputs = this.dom.searchForm.querySelectorAll("input.tr-datepicker[data-field]");
        var i;
        var key;

        for (i = 0; i < inputs.length; i++) {
            var options = cloneObject(this.datepickerOptions);
            var fieldOptions = inputs[i]._trDatepickerOptions || {};
            for (key in fieldOptions) {
                if (fieldOptions.hasOwnProperty(key)) {
                    options[key] = fieldOptions[key];
                }
            }
            if (!options.dateFormat) {
                options.dateFormat = "yy-mm-dd";
            }
            if (!options.searchDateFormat) {
                options.searchDateFormat = "yy-mm-dd";
            }
            inputs[i]._trDatepickerSearchFormat = options.searchDateFormat;
            delete options.searchDateFormat;
            if (typeof options.showButtonPanel === "undefined") {
                options.showButtonPanel = true;
            }
            inputs[i]._trDatepickerOnSelect = options.onSelect;

            /* Apply Select2 on month/year dropdowns each time the datepicker
               opens or navigates, so hover colour follows the theme. */
            var s2Opts = {
                minimumResultsForSearch: Infinity,
                width: "resolve",
                dropdownCssClass: "tr-datepicker-select2-dropdown"
            };
            options.beforeShow = function (input, inst) {
                global.setTimeout(function () {
                    inst.dpDiv.find("select.ui-datepicker-month, select.ui-datepicker-year")
                        .each(function () {
                            if (!global.jQuery(this).hasClass("select2-hidden-accessible")) {
                                global.jQuery(this).select2(s2Opts);
                            }
                        });
                }, 0);
            };
            options.onChangeMonthYear = function (year, month, inst) {
                global.setTimeout(function () {
                    inst.dpDiv.find("select.ui-datepicker-month, select.ui-datepicker-year")
                        .each(function () {
                            if (!global.jQuery(this).hasClass("select2-hidden-accessible")) {
                                global.jQuery(this).select2(s2Opts);
                            }
                        });
                }, 0);
            };

            global.jQuery(inputs[i]).datepicker(options);
        }

        var ranges = this.dom.searchForm.querySelectorAll(".tr-daterange");
        for (i = 0; i < ranges.length; i++) {
            (function (range) {
                var from = range.querySelector(".tr-datepicker-from");
                var to = range.querySelector(".tr-datepicker-to");
                if (!from || !to) {
                    return;
                }

                global.jQuery(from).datepicker("option", "onSelect", function (dateText, instance) {
                    self._refreshDatepickerRange(range);
                    if (isFunction(from._trDatepickerOnSelect)) {
                        from._trDatepickerOnSelect.call(from, dateText, instance);
                    }
                });
                global.jQuery(to).datepicker("option", "onSelect", function (dateText, instance) {
                    self._refreshDatepickerRange(range);
                    if (isFunction(to._trDatepickerOnSelect)) {
                        to._trDatepickerOnSelect.call(to, dateText, instance);
                    }
                });
                on(from, "change", function () {
                    self._refreshDatepickerRange(range);
                });
                on(to, "change", function () {
                    self._refreshDatepickerRange(range);
                });
                self._refreshDatepickerRange(range);
            })(ranges[i]);
        }
    };

    TableRenderer.prototype._refreshDatepickerRange = function (range) {
        if (!range || !global.jQuery || !isFunction(global.jQuery.fn.datepicker)) {
            return;
        }
        var from = range.querySelector(".tr-datepicker-from");
        var to = range.querySelector(".tr-datepicker-to");
        if (!from || !to) {
            return;
        }
        try {
            global.jQuery(to).datepicker("option", "minDate", from.value || null);
            global.jQuery(from).datepicker("option", "maxDate", to.value || null);
        } catch (ignore) {
            /* Keep typed values even when they do not match dateFormat yet. */
        }
    };

    TableRenderer.prototype._refreshAllDatepickerRanges = function () {
        if (!this.dom.searchForm) {
            return;
        }
        var ranges = this.dom.searchForm.querySelectorAll(".tr-daterange");
        var i;
        for (i = 0; i < ranges.length; i++) {
            this._refreshDatepickerRange(ranges[i]);
        }
    };

    TableRenderer.prototype._formatDatepickerForSearch = function (element) {
        if (
            !element ||
            !element.value ||
            !global.jQuery ||
            !global.jQuery.datepicker ||
            !isFunction(global.jQuery.datepicker.formatDate)
        ) {
            return element ? element.value : "";
        }

        try {
            var date = global.jQuery(element).datepicker("getDate");
            if (date) {
                return global.jQuery.datepicker.formatDate(
                    element._trDatepickerSearchFormat || "yy-mm-dd",
                    date
                );
            }
        } catch (ignore) {
            /* Return the typed value when it cannot be parsed by Datepicker. */
        }
        return element.value;
    };

    TableRenderer.prototype._syncDatepicker = function (element) {
        if (
            !element ||
            !global.jQuery ||
            !global.jQuery.fn ||
            !isFunction(global.jQuery.fn.datepicker)
        ) {
            return;
        }
        var datepicker = global.jQuery(element);
        if (datepicker.hasClass("hasDatepicker")) {
            if (!element.value) {
                datepicker.datepicker("setDate", null);
                return;
            }
            try {
                var date = global.jQuery.datepicker.parseDate(
                    element._trDatepickerSearchFormat || "yy-mm-dd",
                    element.value
                );
                datepicker.datepicker("setDate", date);
            } catch (requestFormatError) {
                try {
                    datepicker.datepicker("setDate", element.value);
                } catch (displayFormatError) {
                    /* Leave an invalid manually supplied value unchanged. */
                }
            }
        }
    };

    /* Enhance search selects when jQuery Select2 is available. */
    TableRenderer.prototype._initSelect2 = function () {
        if (
            !global.jQuery ||
            !global.jQuery.fn ||
            !isFunction(global.jQuery.fn.select2) ||
            !this.dom.searchForm
        ) {
            return;
        }

        var selects = this.dom.searchForm.querySelectorAll("select.tr-select2[data-field]");
        var i;
        var key;
        for (i = 0; i < selects.length; i++) {
            var options = cloneObject(this.select2Options);
            var fieldOptions = selects[i]._trSelect2Options || {};
            for (key in fieldOptions) {
                if (fieldOptions.hasOwnProperty(key)) {
                    options[key] = fieldOptions[key];
                }
            }
            if (typeof options.placeholder === "undefined") {
                options.placeholder = selects[i].getAttribute("data-placeholder") || "Chọn...";
            }
            /* allowClear is not supported together with multiple select. */
            if (selects[i]._trMultiple) {
                options.allowClear = false;
                options.multiple = true;
            } else if (typeof options.allowClear === "undefined") {
                options.allowClear = true;
            }
            if (typeof options.minimumResultsForSearch === "undefined") {
                options.minimumResultsForSearch = 6;
            }
            if (!options.width) {
                options.width = "resolve";
            }
            global.jQuery(selects[i]).select2(options);
        }
    };

    /* Call each search field's options provider (if any) after render.
       Provider: function(field, setOptions) — return an array for a sync
       source, or call setOptions(array) later for an async source. */
    TableRenderer.prototype._loadFieldOptions = function () {
        var self = this;
        var i;
        for (i = 0; i < this.searchFields.length; i++) {
            (function (field) {
                var provider = self._getFieldProvider(field);
                if (!provider) {
                    return;
                }
                /* Field phụ thuộc field khác: nạp theo giá trị field cha. */
                if (self._getDependsOn(field).length) {
                    self._refreshDependentField(field);
                    return;
                }
                var applied = false;
                var setter = function (opts) {
                    applied = true;
                    self.setFieldOptions(field.name, opts);
                };
                var result = provider(field, setter, self._providerContext(field));
                /* Support a synchronous array return value. */
                if (!applied && isArray(result)) {
                    self.setFieldOptions(field.name, result);
                } else if (!applied && result && isFunction(result.then)) {
                    result.then(setter, function () { setter([]); });
                }
            })(this.searchFields[i]);
        }
    };

    /* ---------------- Dependent (cascading) select fields ----------------
       searchField.dependsOn = "process" | ["process", ...]
       Khi field cha đổi: xoá lựa chọn của field con, gọi lại optionsProvider
       của field con với context.values = { process: <giá trị> }. */

    TableRenderer.prototype._getFieldProvider = function (field) {
        if (isFunction(field._optionsProvider)) {
            return field._optionsProvider;
        }
        return isFunction(field.optionsProvider) ? field.optionsProvider : null;
    };

    TableRenderer.prototype._getDependsOn = function (field) {
        var d = field.dependsOn;
        if (!d) {
            return [];
        }
        return isArray(d) ? d : [d];
    };

    /* Giá trị thô (chưa format) của 1 field: string hoặc array (multiple). */
    TableRenderer.prototype._getRawFieldValue = function (name) {
        if (!this.dom.searchForm) {
            return "";
        }
        var el = this.dom.searchForm.querySelector("[data-field='" + name + "']");
        if (!el) {
            return "";
        }
        if (el._trMultiple) {
            var selected = [];
            var o;
            for (o = 0; o < el.options.length; o++) {
                if (el.options[o].selected && el.options[o].value !== "") {
                    selected.push(el.options[o].value);
                }
            }
            return selected;
        }
        return el.value === null || typeof el.value === "undefined" ? "" : el.value;
    };

    function hasValue(v) {
        return isArray(v) ? v.length > 0 : (v !== null && typeof v !== "undefined" && String(v) !== "");
    }

    TableRenderer.prototype._providerContext = function (field) {
        var parents = this._getDependsOn(field);
        var values = {};
        var i;
        for (i = 0; i < parents.length; i++) {
            values[parents[i]] = this._getRawFieldValue(parents[i]);
        }
        return { values: values, filters: this._collectFilters(), table: this };
    };

    /* Nạp lại options cho 1 field phụ thuộc.
       desired: giá trị muốn chọn lại sau khi nạp xong (dùng ở setSearchModel). */
    TableRenderer.prototype._refreshDependentField = function (field, desired, desiredMap) {
        var self = this;
        var el = this.dom.searchForm && this.dom.searchForm.querySelector(
            "select.tr-select2[data-field='" + field.name + "']"
        );
        if (!el) {
            return;
        }
        this._optSeq = this._optSeq || {};
        var seq = (this._optSeq[field.name] = (this._optSeq[field.name] || 0) + 1);
        var parents = this._getDependsOn(field);
        var ready = true;
        var i;
        for (i = 0; i < parents.length; i++) {
            if (!hasValue(this._getRawFieldValue(parents[i]))) {
                ready = false;
            }
        }
        var required = field.dependsOnRequired !== false;

        /* Xoá lựa chọn cũ (không còn hợp lệ với field cha mới). */
        this._setFieldValue(el, "");

        function finish(opts) {
            if (seq !== self._optSeq[field.name]) {
                return; /* response cũ, đã có lần nạp mới hơn */
            }
            self.setFieldOptions(field.name, isArray(opts) ? opts : []);
            if (hasValue(desired)) {
                if (el._trMultiple && typeof desired === "string") {
                    desired = field.joinWith !== undefined
                        ? desired.split(field.joinWith === true ? "," : field.joinWith)
                        : [desired];
                }
                self._setFieldValue(el, desired);
                self._syncSelect2(el);
            }
            el.disabled = false;
            self._syncSelect2(el);
            self._refreshDependents(field.name, desiredMap);
        }

        if (!ready && required) {
            this.setFieldOptions(field.name, []);
            el.disabled = true;
            this._syncSelect2(el);
            this._refreshDependents(field.name, desiredMap);
            return;
        }

        var provider = this._getFieldProvider(field);
        if (!provider) {
            return;
        }
        /* Danh sách đã được làm rỗng nên chưa thể chọn nhầm: không cần disable
           trong lúc đang nạp (tránh nháy xám/sáng). */
        this.setFieldOptions(field.name, []);

        var applied = false;
        var setter = function (opts) {
            if (applied) { return; }
            applied = true;
            finish(opts);
        };
        var result;
        try {
            result = provider(field, setter, this._providerContext(field));
        } catch (e) {
            if (global.console && global.console.error) {
                global.console.error("TableRenderer: optionsProvider error", e);
            }
            setter([]);
            return;
        }
        if (!applied && isArray(result)) {
            setter(result);
        } else if (!applied && result && isFunction(result.then)) {
            result.then(setter, function () { setter([]); });
        }
    };

    /* Field cha đổi => nạp lại tất cả field con trực tiếp. */
    TableRenderer.prototype._refreshDependents = function (parentName, desiredMap) {
        var i;
        for (i = 0; i < this.searchFields.length; i++) {
            var f = this.searchFields[i];
            if (this._getDependsOn(f).indexOf(parentName) !== -1) {
                this._refreshDependentField(
                    f,
                    desiredMap ? desiredMap[f.name] : undefined,
                    desiredMap
                );
            }
        }
    };

    /* Làm mới các field phụ thuộc "gốc" (cha không phụ thuộc field khác);
       các field con sâu hơn được cascade tự động. */
    TableRenderer.prototype._refreshAllDependents = function (desiredMap) {
        var i;
        for (i = 0; i < this.searchFields.length; i++) {
            var f = this.searchFields[i];
            var parents = this._getDependsOn(f);
            if (!parents.length) {
                continue;
            }
            var root = true;
            var p;
            for (p = 0; p < parents.length; p++) {
                var pf = this._getSearchFieldConfig(parents[p]);
                if (pf && this._getDependsOn(pf).length) {
                    root = false;
                }
            }
            if (root) {
                this._refreshDependentField(
                    f,
                    desiredMap ? desiredMap[f.name] : undefined,
                    desiredMap
                );
            }
        }
    };

    /* Lắng nghe thay đổi của field cha. */
    TableRenderer.prototype._bindDependentFields = function () {
        var self = this;
        var bound = {};
        var i;
        for (i = 0; i < this.searchFields.length; i++) {
            var parents = this._getDependsOn(this.searchFields[i]);
            var p;
            for (p = 0; p < parents.length; p++) {
                if (bound[parents[p]]) {
                    continue;
                }
                bound[parents[p]] = true;
                (function (name) {
                    var el = self.dom.searchForm.querySelector("[data-field='" + name + "']");
                    if (!el) {
                        return;
                    }
                    var handler = function () { self._refreshDependents(name); };
                    if (global.jQuery && isFunction(global.jQuery.fn.on)) {
                        global.jQuery(el).on("change", handler);
                    } else {
                        on(el, "change", handler);
                    }
                })(parents[p]);
            }
        }
    };

    /* Replace the <option> list of a select search field at runtime, keeping
       the current selection when still valid. Works with Select2. */
    TableRenderer.prototype.setFieldOptions = function (name, optionList) {
        if (!this.dom.searchForm) {
            return this;
        }
        var select = this.dom.searchForm.querySelector(
            "select.tr-select2[data-field='" + name + "']"
        );
        if (!select) {
            return this;
        }

        optionList = isArray(optionList) ? optionList : [];

        /* Preserve current value(s). */
        var previous = {};
        var opts = select.options;
        var o;
        for (o = 0; o < opts.length; o++) {
            if (opts[o].selected && opts[o].value !== "") {
                previous[opts[o].value] = true;
            }
        }

        /* Rebuild options. */
        select.innerHTML = "";
        if (!select._trMultiple) {
            var placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.appendChild(
                document.createTextNode(select.getAttribute("data-placeholder") || "Chọn...")
            );
            select.appendChild(placeholder);
        }
        var i;
        for (i = 0; i < optionList.length; i++) {
            var opt = document.createElement("option");
            opt.value = String(optionList[i].value);
            opt.appendChild(document.createTextNode(optionList[i].label));
            if (previous[String(optionList[i].value)]) {
                opt.selected = true;
            }
            select.appendChild(opt);
        }

        this._syncSelect2(select);
        return this;
    };

    TableRenderer.prototype._initPageSizeSelect2 = function () {
        if (
            !this.dom.pageSizeSelect ||
            !global.jQuery ||
            !global.jQuery.fn ||
            !isFunction(global.jQuery.fn.select2)
        ) {
            return;
        }

        var options = cloneObject(this.pageSizeSelect2Options);
        if (typeof options.minimumResultsForSearch === "undefined") {
            options.minimumResultsForSearch =
                typeof this.select2Options.minimumResultsForSearch === "number"
                    ? this.select2Options.minimumResultsForSearch
                    : 6;
        }
        if (!options.width) {
            options.width = "72px";
        }
        global.jQuery(this.dom.pageSizeSelect).select2(options);
    };

    /* Set a form control's value, handling multiple select (array value). */
    TableRenderer.prototype._setFieldValue = function (element, value) {
        if (element._trMultiple) {
            var selectedValues = isArray(value)
                ? value
                : (value === null || value === undefined || value === "" ? [] : [value]);
            var map = {};
            var v;
            for (v = 0; v < selectedValues.length; v++) {
                map[String(selectedValues[v])] = true;
            }
            var opts = element.options;
            var o;
            for (o = 0; o < opts.length; o++) {
                opts[o].selected = !!map[opts[o].value];
            }
        } else {
            element.value = value === null || value === undefined ? "" : value;
        }
    };

    /* Keep the Select2 UI in sync after a programmatic value change. */
    TableRenderer.prototype._syncSelect2 = function (element) {
        if (
            element &&
            element.tagName &&
            element.tagName.toLowerCase() === "select" &&
            global.jQuery &&
            global.jQuery.fn &&
            isFunction(global.jQuery.fn.select2)
        ) {
            global.jQuery(element).trigger("change.select2");
        }
    };

    /* Look up the search field config by its name. */
    TableRenderer.prototype._getSearchFieldConfig = function (name) {
        var i;
        for (i = 0; i < this.searchFields.length; i++) {
            if (this.searchFields[i].name === name) {
                return this.searchFields[i];
            }
        }
        return null;
    };

    /* Apply a field's valueFormatter / joinWith to the raw collected value. */
    TableRenderer.prototype._formatFilterValue = function (field, value) {
        if (!field) {
            return value;
        }
        if (isFunction(field._valueFormatter)) {
            return field._valueFormatter(value, field);
        }
        /* joinWith: chuyển array thành chuỗi, mặc định "," */
        if (field.joinWith !== undefined && isArray(value)) {
            return value.join(field.joinWith === true ? "," : field.joinWith);
        }
        return value;
    };

    /* Collect all filter values from the search form. */
    TableRenderer.prototype._collectFilters = function () {
        var filters = {};
        if (!this.dom.searchForm) {
            return filters;
        }
        var inputs = this.dom.searchForm.querySelectorAll("[data-field]");
        var i;
        for (i = 0; i < inputs.length; i++) {
            var el = inputs[i];
            var name = el.getAttribute("data-field");
            var fieldCfg = this._getSearchFieldConfig(name);

            /* Multiple select returns an array of selected values. */
            if (el._trMultiple) {
                var selected = [];
                var opts = el.options;
                var o;
                for (o = 0; o < opts.length; o++) {
                    if (opts[o].selected && opts[o].value !== "") {
                        selected.push(opts[o].value);
                    }
                }
                if (selected.length) {
                    filters[name] = this._formatFilterValue(fieldCfg, selected);
                }
                continue;
            }

            var value = el.value;
            if ((" " + el.className + " ").indexOf(" tr-datepicker ") !== -1) {
                value = this._formatDatepickerForSearch(el);
            }
            if (value !== null && String(value) !== "") {
                filters[name] = this._formatFilterValue(fieldCfg, value);
            }
        }
        return filters;
    };

    /* ------------------------- Header / sort ------------------------- */

    TableRenderer.prototype._renderHeader = function () {
        var self = this;
        var thead = this.dom.thead;
        thead.innerHTML = "";

        var tr = document.createElement("tr");
        var i;
        for (i = 0; i < this.columns.length; i++) {
            (function (col) {
                var th = document.createElement("th");
                th.className = "tr-th";
                if (col.type === "actions") {
                    th.className += " tr-th-actions";
                }
                th.className += columnLayoutClass(col);
                if (col.className) {
                    th.className += " " + col.className;
                }
                if (col.align) {
                    th.style.textAlign = col.align;
                }
                applyColumnSize(th, col);

                var titleSpan = document.createElement("span");
                titleSpan.appendChild(document.createTextNode(col.title || col.field));
                th.appendChild(titleSpan);

                if (col.sortable) {
                    th.className += " tr-sortable";
                    var indicator = document.createElement("span");
                    indicator.className = "tr-sort-indicator";
                    if (self.state.sort.field === col.field) {
                        if (self.state.sort.type === "ASC") {
                            indicator.innerHTML = "&#9650;"; /* up */
                            th.className += " tr-sorted-asc";
                        } else if (self.state.sort.type === "DESC") {
                            indicator.innerHTML = "&#9660;"; /* down */
                            th.className += " tr-sorted-desc";
                        } else {
                            indicator.innerHTML = "&#8693;";
                        }
                    } else {
                        indicator.innerHTML = "&#8693;"; /* up/down */
                    }
                    th.appendChild(indicator);

                    on(th, "click", function () {
                        self._cycleSort(col.field);
                    });
                }

                tr.appendChild(th);
            })(this.columns[i]);
        }
        thead.appendChild(tr);
    };

    /* Cycle: current field ASC -> DESC -> NONE. */
    TableRenderer.prototype._cycleSort = function (field) {
        if (this.state.sort.field !== field) {
            this.state.sort.field = field;
            this.state.sort.type = "ASC";
        } else if (this.state.sort.type === "ASC") {
            this.state.sort.type = "DESC";
        } else if (this.state.sort.type === "DESC") {
            this.state.sort.field = null;
            this.state.sort.type = null;
        } else {
            this.state.sort.type = "ASC";
        }
        this.state.page = 1;
        this._renderHeader();
        this.reload();
    };

    /* ------------------------- Data loading ------------------------- */

    TableRenderer.prototype._buildRequest = function () {
        return {
            page: this.state.page,
            pageSize: this.state.pageSize,
            sort: cloneObject(this.state.sort),
            filters: cloneObject(this.state.filters)
        };
    };

    TableRenderer.prototype._load = function () {
        var self = this;

        if (!isFunction(this.searchFunction)) {
            throw new Error("TableRenderer: searchFunction is required.");
        }

        this._loadSeq = (this._loadSeq || 0) + 1;
        var seq = this._loadSeq;
        var wrap = this.dom.tableWrap;
        /* Giữ nguyên chiều cao bảng trong lúc load để layout không nhảy. */
        if (wrap) {
            if (!this._pendingLoads) {
                wrap.style.minHeight = wrap.offsetHeight + "px";
            }
        }
        this._showTableLoading();
        this._pendingLoads = (this._pendingLoads || 0) + 1;
        var request = this._buildRequest();

        this.searchFunction(request, function (response) {
            self._pendingLoads = Math.max(0, (self._pendingLoads || 1) - 1);
            /* Bỏ qua response cũ khi đã có request mới hơn. */
            if (seq !== self._loadSeq) {
                return;
            }
            response = response || {};

            self.state.total = typeof response.total === "number" ? response.total : 0;
            if (typeof response.page === "number") {
                self.state.page = response.page;
            }
            /* Do NOT update pageSize from API response — only the user's explicit
               action (setPageSize / setSearchModel) should change the selected size. */
            self.currentData = isArray(response.data) ? response.data : [];

            self._renderBody();
            self._renderStatistic();
            self._renderPagination();
            if (wrap) {
                wrap.style.minHeight = "";
            }
            self._hideTableLoading();

            if (isFunction(self.onDataLoaded)) {
                self.onDataLoaded(response);
            }
        });
    };

    /* Loading khi table tự load dữ liệu (options.loading):
       1) progressBar = false  -> không hiện gì, không xét delay.
       2) progressBar = true   -> chờ `delay` ms; nếu API vẫn chưa trả về thì
          hiện thanh tiến trình ở mép trên bảng. API nhanh hơn delay thì huỷ
          timer, không hiện gì. Table gọi API ngay, không chờ loading.
       Đã hiện thì giữ tối thiểu TABLE_LOADING_MIN để không chớp; request chậm
       hơn TABLE_LOADING_SLOW (tính từ lúc thanh hiện) thì mờ bảng + spinner.
       Không dùng overlay toàn trang. */
    var TABLE_LOADING_MIN = 500;
    var TABLE_LOADING_SLOW = 800;

    function addClass(el, name) {
        if ((" " + el.className + " ").indexOf(" " + name + " ") === -1) {
            el.className += " " + name;
        }
    }

    function removeClass(el, name) {
        el.className = (" " + el.className + " ")
            .replace(" " + name + " ", " ")
            .replace(/^\s+|\s+$/g, "");
    }

    TableRenderer.prototype._showTableLoading = function () {
        var self = this;
        var wrap = this.dom.tableWrap;
        var config = this.loadingConfig;
        if (!wrap || !config.progressBar) {
            return;
        }
        /* delay <= 0 hoặc không hợp lệ (NaN) => hiện ngay. */
        var delay = config.delay;

        if (this._loadingMinTimer) {
            global.clearTimeout(this._loadingMinTimer);
            this._loadingMinTimer = null;
        }
        if (this._loadingSlowTimer) {
            global.clearTimeout(this._loadingSlowTimer);
            this._loadingSlowTimer = null;
        }
        if (this._loadingStartTimer) {
            global.clearTimeout(this._loadingStartTimer);
            this._loadingStartTimer = null;
        }

        function start() {
            self._loadingStartTimer = null;
            if (!self._loadingShown) {
                self._loadingShown = new Date().getTime();
                addClass(wrap, "tr-busy");
            }
            self._loadingSlowTimer = global.setTimeout(function () {
                self._loadingSlowTimer = null;
                addClass(wrap, "tr-is-loading");
            }, TABLE_LOADING_SLOW);
        }

        /* Thanh đang hiện (load liên tiếp) thì giữ luôn, không chờ delay lại. */
        if (this._loadingShown || !(delay > 0)) {
            start();
        } else {
            this._loadingStartTimer = global.setTimeout(start, delay);
        }
    };

    TableRenderer.prototype._hideTableLoading = function () {
        var self = this;
        var wrap = this.dom.tableWrap;
        if (this._loadingStartTimer) {
            global.clearTimeout(this._loadingStartTimer);
            this._loadingStartTimer = null;
        }
        if (this._loadingSlowTimer) {
            global.clearTimeout(this._loadingSlowTimer);
            this._loadingSlowTimer = null;
        }
        if (!wrap || !this._loadingShown) {
            return;
        }
        removeClass(wrap, "tr-is-loading");
        var wait = TABLE_LOADING_MIN - (new Date().getTime() - this._loadingShown);
        function remove() {
            self._loadingMinTimer = null;
            self._loadingShown = 0;
            removeClass(wrap, "tr-busy");
        }
        if (wait > 0) {
            this._loadingMinTimer = global.setTimeout(remove, wait);
        } else {
            remove();
        }
    };

    /* Overlay loading cho getAllData() (export): bật NGAY, không phụ thuộc
       option. this.loading = overlay do chính table này bật, nên khi tắt
       không tắt nhầm overlay do code ngoài bật bằng showLoading(). */
    TableRenderer.prototype._setLoading = function (flag) {
        if (flag) {
            this.loading = true;
            Loading.show();
            return;
        }
        if (this.loading) {
            this.loading = false;
            Loading.hide();
        }
    };

    /* ------------------------- Body render ------------------------- */

    TableRenderer.prototype._renderBody = function () {
        var self = this;
        var tbody = this.dom.tbody;
        tbody.innerHTML = "";

        if (!this.currentData.length) {
            var emptyTr = document.createElement("tr");
            var emptyTd = document.createElement("td");
            emptyTd.className = "tr-empty";
            emptyTd.setAttribute("colspan", String(this.columns.length || 1));
            emptyTd.appendChild(document.createTextNode("No data found"));
            emptyTr.appendChild(emptyTd);
            tbody.appendChild(emptyTr);
            return;
        }

        var rowIndex;
        for (rowIndex = 0; rowIndex < this.currentData.length; rowIndex++) {
            (function (row, index) {
                var tr = document.createElement("tr");
                tr.className = "tr-row";

                var c;
                for (c = 0; c < self.columns.length; c++) {
                    var col = self.columns[c];
                    var td = document.createElement("td");
                    td.className = "tr-td";
                    if (col.className) {
                        td.className += " " + col.className;
                    }
                    td.className += columnLayoutClass(col);
                    if (col.align) {
                        td.style.textAlign = col.align;
                    }
                    applyColumnSize(td, col);

                    if (col.type === "actions") {
                        td.className += " tr-action-cell";
                        self._renderRowActions(td, col.actions || [], row, index);
                    } else {
                        var value = row[col.field];
                        if (isFunction(col.render)) {
                            /* Custom renderer returns an HTML string. */
                            td.innerHTML = col.render(value, row, index);
                        } else {
                            td.innerHTML = escapeHtml(value);
                        }
                    }
                    tr.appendChild(td);
                }

                on(tr, "click", function () {
                    if (isFunction(self.onRowClick)) {
                        self.onRowClick(row, index);
                    }
                });

                tbody.appendChild(tr);
            })(this.currentData[rowIndex], rowIndex);
        }
    };

    /* Resolve a dynamic action flag.
       Accepts: boolean | function(row,index) | string (field name whose
       truthy value disables) | { field, equals } | { field, values: [...] }. */
    function resolveActionFlag(flag, row, index) {
        if (typeof flag === "boolean") {
            return flag;
        }
        if (isFunction(flag)) {
            return !!flag(row, index);
        }
        if (typeof flag === "string") {
            return !!row[flag];
        }
        if (flag && typeof flag === "object" && flag.field) {
            var val = row[flag.field];
            if (isArray(flag.values)) {
                var k;
                for (k = 0; k < flag.values.length; k++) {
                    if (flag.values[k] === val) { return true; }
                }
                return false;
            }
            if (typeof flag.equals !== "undefined") {
                return val === flag.equals;
            }
            return !!val;
        }
        return false;
    }

    TableRenderer.prototype._renderRowActions = function (cell, actions, row, index) {
        var self = this;
        var actionWrap = document.createElement("span");
        actionWrap.className = "tr-row-actions";
        var i;

        for (i = 0; i < actions.length; i++) {
            (function (actionConfig) {
                if (
                    isFunction(actionConfig.visible) &&
                    !actionConfig.visible(row, index)
                ) {
                    return;
                }

                var isIcon = !!actionConfig.iconClass;
                var isDisabled = resolveActionFlag(actionConfig.disabled, row, index);

                var link = document.createElement("a");
                var href = isFunction(actionConfig.href)
                    ? actionConfig.href(row, index)
                    : actionConfig.href;
                href = href || "#";

                link.className = "tr-action-link";
                if (isIcon) {
                    link.className += " tr-action-icon";
                }
                if (actionConfig.variant) {
                    link.className += " tr-action-" + actionConfig.variant;
                }
                if (actionConfig.className) {
                    link.className += " " + actionConfig.className;
                }
                if (isDisabled) {
                    link.className += " tr-action-disabled";
                    link.setAttribute("aria-disabled", "true");
                }
                link.href = href;
                if (actionConfig.target) {
                    link.target = actionConfig.target;
                }

                var tipText = actionConfig.title || actionConfig.tooltip;
                if (tipText) {
                    link.title = tipText;
                }

                if (isIcon) {
                    var icon = document.createElement("i");
                    icon.className = actionConfig.iconClass;
                    icon.setAttribute("aria-hidden", "true");
                    link.appendChild(icon);
                    if (actionConfig.text || actionConfig.label) {
                        var sr = document.createElement("span");
                        sr.className = "tr-visually-hidden";
                        sr.appendChild(
                            document.createTextNode(actionConfig.text || actionConfig.label)
                        );
                        link.appendChild(sr);
                    }
                } else {
                    var actionText = isFunction(actionConfig.text)
                        ? actionConfig.text(row, index)
                        : actionConfig.textField
                            ? row[actionConfig.textField]
                            : actionConfig.text || actionConfig.label || "Action";
                    link.appendChild(
                        document.createTextNode(
                            actionText === null || typeof actionText === "undefined"
                                ? ""
                                : String(actionText)
                        )
                    );
                }

                on(link, "click", function (event) {
                    event = event || global.event;
                    if (event.stopPropagation) {
                        event.stopPropagation();
                    } else {
                        event.cancelBubble = true;
                    }
                    if (href === "#") {
                        if (event.preventDefault) {
                            event.preventDefault();
                        } else {
                            event.returnValue = false;
                        }
                    }
                    if (resolveActionFlag(actionConfig.disabled, row, index)) {
                        return;
                    }
                    if (isFunction(actionConfig.onClick)) {
                        actionConfig.onClick(row, index, event);
                    }
                });

                actionWrap.appendChild(link);
            })(actions[i]);
        }

        cell.appendChild(actionWrap);
    };

    /* ------------------------- Statistic ------------------------- */

    TableRenderer.prototype._renderStatistic = function () {
        var total = this.state.total;
        var el = this.dom.statistic;

        if (!total) {
            el.innerHTML = "Showing 0 to 0 of 0 entries";
            return;
        }

        var from = (this.state.page - 1) * this.state.pageSize + 1;
        var to = Math.min(this.state.page * this.state.pageSize, total);

        el.innerHTML =
            "Showing " + from + " to " + to + " of " + total + " entries";
    };

    /* ------------------------- Pagination ------------------------- */

    TableRenderer.prototype._totalPages = function () {
        if (!this.state.total || !this.state.pageSize) {
            return 1;
        }
        return Math.max(1, Math.ceil(this.state.total / this.state.pageSize));
    };

    TableRenderer.prototype._renderPagination = function () {
        var self = this;
        var pagination = this.dom.pagination;
        pagination.innerHTML = "";

        var totalPages = this._totalPages();
        var current = this.state.page;

        function makeButton(label, targetPage, disabled, active) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "tr-page-btn";
            if (active) {
                btn.className += " tr-page-active";
            }
            if (disabled) {
                btn.className += " tr-page-disabled";
                btn.disabled = true;
            }
            btn.innerHTML = label;
            if (!disabled && !active) {
                on(btn, "click", function () {
                    self.gotoPage(targetPage);
                });
            }
            return btn;
        }

        pagination.appendChild(makeButton("&#171; First", 1, current <= 1, false));
        pagination.appendChild(
            makeButton("&#8249; Prev", current - 1, current <= 1, false)
        );

        /* Window of page numbers around the current page. */
        var windowSize = 5;
        var start = Math.max(1, current - Math.floor(windowSize / 2));
        var end = Math.min(totalPages, start + windowSize - 1);
        start = Math.max(1, Math.min(start, end - windowSize + 1));

        var p;
        for (p = start; p <= end; p++) {
            pagination.appendChild(
                makeButton(String(p), p, false, p === current)
            );
        }

        pagination.appendChild(
            makeButton("Next &#8250;", current + 1, current >= totalPages, false)
        );
        pagination.appendChild(
            makeButton("Last &#187;", totalPages, current >= totalPages, false)
        );

        /* Jump to page */
        var jumpWrap = document.createElement("span");
        jumpWrap.className = "tr-page-jump";
        jumpWrap.appendChild(document.createTextNode("Go to "));

        var jumpInput = document.createElement("input");
        jumpInput.type = "number";
        jumpInput.className = "tr-page-jump-input";
        jumpInput.min = "1";
        jumpInput.max = String(totalPages);
        jumpInput.value = String(current);
        on(jumpInput, "keydown", function (e) {
            var key = e.which || e.keyCode;
            if (key === 13) {
                if (e.preventDefault) {
                    e.preventDefault();
                }
                self.gotoPage(parseInt(jumpInput.value, 10));
            }
        });
        jumpWrap.appendChild(jumpInput);

        var jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "tr-page-btn";
        jumpBtn.appendChild(document.createTextNode("Go"));
        on(jumpBtn, "click", function () {
            self.gotoPage(parseInt(jumpInput.value, 10));
        });
        jumpWrap.appendChild(jumpBtn);

        var pageTotal = document.createElement("span");
        pageTotal.className = "tr-page-total";
        pageTotal.appendChild(document.createTextNode("of " + totalPages));
        jumpWrap.appendChild(pageTotal);

        pagination.appendChild(jumpWrap);
    };

    /* ------------------------- Public API ------------------------- */

    /* Reload using the current state (does not re-collect the form). */
    TableRenderer.prototype.reload = function () {
        this._load();
        return this;
    };

    /* Collect the search form, reset to page 1 and reload. */
    TableRenderer.prototype.search = function () {
        this.state.filters = this._collectFilters();
        this.state.page = 1;
        if (isFunction(this.onSearchChanged)) {
            this.onSearchChanged(cloneObject(this.state.filters));
        }
        this._load();
        return this;
    };

    /* Clear the form inputs and reload. */
    TableRenderer.prototype.resetFilter = function () {
        if (this.dom.searchForm) {
            var inputs = this.dom.searchForm.querySelectorAll("[data-field]");
            var i;
            for (i = 0; i < inputs.length; i++) {
                this._setFieldValue(inputs[i], "");
                this._syncDatepicker(inputs[i]);
                this._syncSelect2(inputs[i]);
            }
            this._refreshAllDatepickerRanges();
            this._refreshAllDependents();
        }
        this.state.filters = {};
        this.state.page = 1;
        if (isFunction(this.onSearchChanged)) {
            this.onSearchChanged({});
        }
        this._load();
        return this;
    };

    TableRenderer.prototype.gotoPage = function (page) {
        var totalPages = this._totalPages();
        page = parseInt(page, 10);
        if (isNaN(page)) {
            return this;
        }
        if (page < 1) {
            page = 1;
        }
        if (page > totalPages) {
            page = totalPages;
        }
        if (page === this.state.page) {
            return this;
        }
        this.state.page = page;
        this._load();
        return this;
    };

    TableRenderer.prototype.setPageSize = function (size) {
        size = parseInt(size, 10);
        if (isNaN(size) || size < 1) {
            return this;
        }
        this.state.pageSize = size;
        this.state.page = 1; /* Changing page size must reset to page 1. */
        if (this.dom.pageSizeSelect) {
            this.dom.pageSizeSelect.value = String(size);
            this._syncSelect2(this.dom.pageSizeSelect);
        }
        this._load();
        return this;
    };

    TableRenderer.prototype.setSort = function (sort) {
        sort = sort || {};
        this.state.sort = {
            field: sort.field || null,
            type: sort.type || null
        };
        this.state.page = 1;
        this._renderHeader();
        this._load();
        return this;
    };

    TableRenderer.prototype.getSearchModel = function () {
        return this._buildRequest();
    };

    /* Load every row using the current filters and sort without changing table state. */
    /* Lấy toàn bộ dữ liệu theo filter/sort đã search (export).
       - Overlay toàn trang hiện NGAY và chỉ tắt SAU KHI callback chạy xong.
         Nếu callback trả về Promise (exporter bất đồng bộ) thì chờ Promise
         xong mới tắt.
       - callback(data, response, error): lỗi thì data = [] và error có giá trị.
         Lỗi gồm: searchFunction gọi callback(null, err) / callback({error}),
         searchFunction ném exception, hoặc quá thời gian options.exportTimeout.
       - Mỗi lần gọi chỉ chạy callback đúng 1 lần (response về muộn sau
         timeout bị bỏ qua). */
    TableRenderer.prototype.getAllData = function (callback) {
        var self = this;
        var request = this._buildRequest();
        if (!isFunction(this.searchFunction)) {
            throw new Error("TableRenderer: searchFunction is required.");
        }
        request.page = 1;
        request.pageSize = this.state.total || this.state.pageSize;

        var done = false;
        var timer = null;

        function finish(data, response, error) {
            if (done) {
                return;
            }
            done = true;
            if (timer) {
                global.clearTimeout(timer);
                timer = null;
            }
            var result;
            try {
                if (isFunction(callback)) {
                    result = callback(data, response, error);
                }
            } catch (e) {
                self._setLoading(false);
                throw e;
            }
            if (result && isFunction(result.then)) {
                var hide = function () { self._setLoading(false); };
                result.then(hide, hide);
            } else {
                self._setLoading(false);
            }
        }

        this._setLoading(true);

        if (this.exportTimeout > 0) {
            timer = global.setTimeout(function () {
                timer = null;
                finish([], null, new Error("TableRenderer: getAllData timeout after " +
                    self.exportTimeout + "ms"));
            }, this.exportTimeout);
        }

        try {
            this.searchFunction(request, function (response, error) {
                if (!error && response && response.error) {
                    error = response.error;
                }
                if (!error && !response) {
                    error = new Error("TableRenderer: empty response");
                }
                if (error) {
                    finish([], response || null, error);
                    return;
                }
                finish(isArray(response.data) ? response.data : [], response, null);
            });
        } catch (e) {
            finish([], null, e);
        }
        return this;
    };

    TableRenderer.prototype.setSearchModel = function (model) {
        model = model || {};
        if (typeof model.page === "number") {
            this.state.page = model.page;
        }
        if (typeof model.pageSize === "number") {
            this.state.pageSize = model.pageSize;
            if (this.dom.pageSizeSelect) {
                this.dom.pageSizeSelect.value = String(model.pageSize);
                this._syncSelect2(this.dom.pageSizeSelect);
            }
        }
        if (model.sort) {
            this.state.sort = {
                field: model.sort.field || null,
                type: model.sort.type || null
            };
        }
        if (model.filters) {
            this.state.filters = cloneObject(model.filters);
            /* Reflect filters into native controls and their Select2 UI. */
            if (this.dom.searchForm) {
                var inputs = this.dom.searchForm.querySelectorAll("[data-field]");
                var i;
                for (i = 0; i < inputs.length; i++) {
                    var fieldName = inputs[i].getAttribute("data-field");
                    this._setFieldValue(
                        inputs[i],
                        this.state.filters.hasOwnProperty(fieldName)
                            ? this.state.filters[fieldName]
                            : ""
                    );
                    this._syncDatepicker(inputs[i]);
                    this._syncSelect2(inputs[i]);
                }
                this._refreshAllDatepickerRanges();
                this._refreshAllDependents(this.state.filters);
            }
        }
        this._renderHeader();
        this._load();
        return this;
    };

    function resolveRegisteredFunction(registry, name, type) {
        if (isFunction(name)) {
            return name;
        }
        if (!name) {
            return null;
        }
        if (!registry || !isFunction(registry[name])) {
            throw new Error(
                "TableRenderer: " + type + " '" + name + "' is not registered."
            );
        }
        return registry[name];
    }

    function hydrateActions(actions, handlers) {
        var hydrated = [];
        var i;
        actions = actions || [];
        for (i = 0; i < actions.length; i++) {
            var action = cloneObject(actions[i]);
            if (action.handler) {
                action.onClick = resolveRegisteredFunction(
                    handlers,
                    action.handler,
                    "handler"
                );
            }
            if (action.visibleHandler) {
                action.visible = resolveRegisteredFunction(
                    handlers,
                    action.visibleHandler,
                    "visible handler"
                );
            }
            if (action.hrefHandler) {
                action.href = resolveRegisteredFunction(
                    handlers,
                    action.hrefHandler,
                    "href handler"
                );
            }
            if (action.disabledHandler) {
                action.disabled = resolveRegisteredFunction(
                    handlers,
                    action.disabledHandler,
                    "disabled handler"
                );
            }
            hydrated.push(action);
        }
        return hydrated;
    }

    function hydrateTableConfig(config, runtime) {
        if (!config || typeof config !== "object") {
            throw new Error("TableRenderer: a table config object is required.");
        }
        runtime = runtime || {};
        var handlers = runtime.handlers || {};
        var renderers = runtime.renderers || {};
        var callbacks = runtime.callbacks || {};
        var optionsProviders = runtime.optionsProviders || {};
        var options = cloneObject(config);
        var i;

        options.containerId = runtime.containerId || config.containerId;
        options.searchFunction = runtime.searchFunction;
        if (!isFunction(options.searchFunction)) {
            throw new Error(
                "TableRenderer: runtime.searchFunction is required when loading DB config."
            );
        }

        options.columns = [];
        var columns = config.columns || [];
        for (i = 0; i < columns.length; i++) {
            var column = cloneObject(columns[i]);
            if (column.renderer) {
                column.render = resolveRegisteredFunction(
                    renderers,
                    column.renderer,
                    "renderer"
                );
            }
            if (column.actions) {
                column.actions = hydrateActions(column.actions, handlers);
            }
            options.columns.push(column);
        }

        options.searchFields = [];
        var searchFields = config.searchFields || [];
        for (i = 0; i < searchFields.length; i++) {
            var searchField = cloneObject(searchFields[i]);
            if (searchField.options) {
                searchField.options = searchField.options.slice(0);
            }
            /* optionsProvider: tên function trong runtime.optionsProviders.
               Function nhận (field, setOptions) — có thể trả về array (sync)
               hoặc gọi setOptions(array) sau khi fetch xong (async). */
            if (searchField.optionsProvider) {
                searchField._optionsProvider = resolveRegisteredFunction(
                    optionsProviders,
                    searchField.optionsProvider,
                    "options provider"
                );
            }
            /* valueFormatter: tên function trong runtime.handlers.
               Nhận (value, field) và trả về giá trị đã format để đưa vào
               request filter, ví dụ multi-select join thành chuỗi. */
            if (searchField.valueFormatter) {
                searchField._valueFormatter = resolveRegisteredFunction(
                    handlers,
                    searchField.valueFormatter,
                    "value formatter"
                );
            }
            options.searchFields.push(searchField);
        }

        options.buttons = [];
        var buttons = config.buttons || [];
        for (i = 0; i < buttons.length; i++) {
            var button = cloneObject(buttons[i]);
            if (button.handler) {
                button.onClick = resolveRegisteredFunction(
                    handlers,
                    button.handler,
                    "handler"
                );
            }
            if (button.actions) {
                button.actions = hydrateActions(button.actions, handlers);
            }
            options.buttons.push(button);
        }

        var eventNames = ["onRowClick", "onDataLoaded", "onSearchChanged"];
        var events = config.events || {};
        for (i = 0; i < eventNames.length; i++) {
            var eventName = eventNames[i];
            if (isFunction(callbacks[eventName])) {
                options[eventName] = callbacks[eventName];
            } else if (events[eventName]) {
                options[eventName] = resolveRegisteredFunction(
                    handlers,
                    events[eventName],
                    "event handler"
                );
            }
        }

        return options;
    }

    /* Export */
    TableRenderer.fromConfig = function (config, runtime) {
        return new TableRenderer(hydrateTableConfig(config, runtime));
    };

    /* ----------------------------------------------------------------
     * Loading — standalone singleton, same pattern as Toast.
     * Safe to call before any TableRenderer instance exists.
     *
     * Usage:
     *   Loading.show();
     *   doSomethingAsync(function () { Loading.hide(); });
     * ---------------------------------------------------------------- */
    var Loading = (function () {
        var overlay = null;

        function getOverlay() {
            if (overlay && overlay.parentNode) {
                return overlay;
            }
            overlay = document.createElement("div");
            overlay.id = "tr-global-loading";
            overlay.style.cssText = [
                "position:fixed",
                "top:0", "left:0", "right:0", "bottom:0",
                "background:rgba(255,255,255,0.72)",
                "z-index:19999",
                "display:none",
                "align-items:center",
                "justify-content:center",
                "flex-direction:column"
            ].join(";");
            var spinner = document.createElement("div");
            spinner.className = "tr-spinner";
            var text = document.createElement("div");
            text.className = "tr-loading-text";
            text.appendChild(document.createTextNode("Loading..."));
            overlay.appendChild(spinner);
            overlay.appendChild(text);
            document.body.appendChild(overlay);
            return overlay;
        }

        var showTimer = null;

        function cancelPending() {
            if (showTimer) {
                global.clearTimeout(showTimer);
                showTimer = null;
            }
        }

        /* show(delay):
             - không tham số / 0: hiện NGAY.
             - delay (ms) > 0   : chỉ hiện nếu hide() chưa được gọi sau delay ms
                                  (API nhanh thì không hiện, tránh chớp).
           hide(): tắt NGAY, đồng thời huỷ lần show(delay) đang chờ. */
        return {
            show: function (delay) {
                cancelPending();
                if (delay > 0) {
                    showTimer = global.setTimeout(function () {
                        showTimer = null;
                        getOverlay().style.display = "flex";
                    }, delay);
                } else {
                    getOverlay().style.display = "flex";
                }
                return Loading;
            },
            hide: function () {
                cancelPending();
                if (overlay) {
                    overlay.style.display = "none";
                }
                return Loading;
            }
        };
    })();

    global.TableRenderer = TableRenderer;
    global.Toast = Toast;
    global.Loading = Loading;

    /* Shorthand globals — same pattern as Toast convenience calls. */
    global.showLoading = function (delay) { Loading.show(delay); };
    global.hideLoading = function () { Loading.hide(); };
})(this);
