# zabbix_browser_addons

[English](README_EN.md) | 简体中文

## 项目简介

这是一个基于 Chrome/Edge 浏览器的 Zabbix 监控系统扩展插件，提供更便捷的 Zabbix 监控体验。通过此插件，用户可以快速查看和管理 Zabbix 监控数据，无需频繁切换页面。支持标签页管理和快速 URL 访问功能。

## 主要功能

- 快速查看 Zabbix 监控数据
- 实时告警通知
- 监控数据可视化展示
- 「大屏展示」中的 ICMP 可达性、文件系统容量、网卡流量与误包、MySQL 实例监控和 Zabbix 服务端健康，自动读取 API Token 可见的官方模板监控项。已有模板正常采集即可使用。
- 兼容环境：zabbix 6.0.48、zabbix 7.0.21、zabbix 7.4.6、zabbix 8.0.0 pre

## 项目截图

![image](./assets/screenshots/1.jpg)
![image](./assets/screenshots/cmdb.png)
![image](./assets/screenshots/10.png)
![image](./assets/screenshots/11.png)
![image](./assets/screenshots/12.png)
![image](./assets/screenshots/13.png)

## 插件市场安装地址

### Chrome

[https://chromewebstore.google.com/detail/zabbix-dashboard/kcnnfpddapjgflocpeojnobdolfaejaa](https://chromewebstore.google.com/detail/zabbix-dashboard/kcnnfpddapjgflocpeojnobdolfaejaa)

### Edge

[https://microsoftedge.microsoft.com/addons/detail/zabbix-dashboard/ccpgeajnamiengocljojcaapifmljiif](https://microsoftedge.microsoft.com/addons/detail/zabbix-dashboard/ccpgeajnamiengocljojcaapifmljiif)

## 更新日志

### [4.1.0] - 2025-02-27

#### 新增 / New Features

- **新增 2 个大屏页面**: 添加了两个新的大屏页面，综合监控大屏和服务可用性大屏
- **CMDB 页面新增分页功能**: 在 CMDB 页面添加了分页功能，提升数据展示的可读性和用户体验

### [4.0.0] - 2025-10-12

#### 新增 / New Features

- **支持 Zabbix 6.x 版本**: 插件现已兼容 Zabbix 6.x 版本，确保在最新版本的 Zabbix 上正常运行
- **多语言支持增强**: 优化了国际化支持，提升了多语言环境下的用户体验
- **删除了主机列表页面**: 为简化用户界面，移除了主机列表页面
- **新增了 CMDB 页面**: 添加了 CMDB 页面

### [3.0.4] - 2025-10-12

#### 改进 / Improvements

- **API认证方式更新**: 根据Zabbix官方文档建议，将API认证方式从请求体中的`auth`属性改为使用`Authorization: Bearer <token>`头部认证
- **API Authentication Update**: Following Zabbix official documentation recommendations, changed API authentication from `auth` property in request body to `Authorization: Bearer <token>` header authentication

## 源码安装方法

1. 下载项目代码
   - 下载地址：https://github.com/X-Mars/zabbix_browser_addons
   - 下载后解压到本地目录
2. 在 Chrome/Edge 浏览器中打开扩展管理页面
   - Chrome: 访问 `chrome://extensions/`
   - Edge: 访问 `edge://extensions/`
3. 开启"开发者模式"
4. 点击"加载已解压的扩展程序"，选择项目目录

![image](./assets/screenshots/6.jpg)
![image](./assets/screenshots/7.jpg)

## 使用说明

### 初始配置

1. 配置 Zabbix 服务器信息
   - 服务器地址
   - API Token/用户认证信息
   - 刷新间隔

2. 点击浏览器工具栏的插件图标即可使用

![image](./assets/screenshots/8.jpg)
![image](./assets/screenshots/9.jpg)

### 功能使用

- 监控面板：展示关键监控指标
- 告警列表：显示最新告警信息
- 数据图表：可视化展示监控数据
- 设置中心：个性化配置选项

### 界面语言

插件自动跟随浏览器界面语言。中文地区使用简体中文词库，英文地区使用英文词库。浏览器界面语言不受支持时，会继续检查浏览器的首选语言列表，均不受支持时使用英文。更改浏览器语言后，重新打开插件页面即可生效。

## 项目结构

## 开发指南

1. 克隆项目
2. 按照安装方法加载插件
3. 修改代码后刷新插件即可

添加语言时，在 `js/core/locales.js` 中按现有键添加对应的语言词库（如 `fr` 或 `pt-BR`），并在 `_locales/<语言>/messages.json` 中添加扩展描述和工具栏提示。缺少的页面译文会逐项回退到英文。

### 自动打包与发布

每次推送到 `main` 后，GitHub Actions 会运行测试，并把 `zabbix_browser_addons-v<版本号>.zip` 上传到该次运行的 Artifacts。版本号取自 `manifest.json`。当版本号高于推送前的 `main` 版本时，工作流还会将 ZIP 附到同版本的 GitHub Release。

## 许可证

MIT License
