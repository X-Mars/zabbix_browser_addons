# Zabbix Browser Extension

English | [简体中文](README.md)

## Introduction
This is a Chrome/Edge browser extension for the Zabbix monitoring system, providing a more convenient monitoring experience. Users can quickly view and manage Zabbix monitoring data without frequently switching pages. It supports tab management and quick URL access functionality.

## Key Features
- Quick access to Zabbix monitoring data
- Real-time alert notifications
- Monitoring data visualization
- Five screens under the big-screen menu read official template items visible to the API token: ICMP reachability, filesystem capacity, network interfaces, MySQL instances, and Zabbix server health. Existing linked templates with collected data work automatically.
- Multi-language support (English/Chinese)
- Compatible environments: Zabbix 6.0.48, Zabbix 7.0.21, Zabbix 7.4.6

## Screenshots
![image](./assets/screenshots/1.jpg)
![image](./assets/screenshots/cmdb_en.png)
![image](./assets/screenshots/10.png)
![image](./assets/screenshots/11.png)

## Webstore Url
### Chrome
[https://chromewebstore.google.com/detail/zabbix-dashboard/kcnnfpddapjgflocpeojnobdolfaejaa](https://chromewebstore.google.com/detail/zabbix-dashboard/kcnnfpddapjgflocpeojnobdolfaejaa)
  
### Edge
[https://microsoftedge.microsoft.com/addons/detail/zabbix-dashboard/ccpgeajnamiengocljojcaapifmljiif](https://microsoftedge.microsoft.com/addons/detail/zabbix-dashboard/ccpgeajnamiengocljojcaapifmljiif)

## Source Installation
1. Download the project code
   - Download from: https://github.com/X-Mars/zabbix_browser_addons
   - Extract to a local directory
2. Open the extension management page in Chrome/Edge
   - Chrome: Navigate to `chrome://extensions/`
   - Edge: Navigate to `edge://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the project directory

![image](./assets/screenshots/6.jpg)
![image](./assets/screenshots/7_en.jpg)

## Usage Guide
### Initial Setup
1. Configure Zabbix server information
   - Server address
   - API Token/Authentication information
   - Refresh interval

2. Click the extension icon in the browser toolbar to start using

![image](./assets/screenshots/8_en.jpg)
![image](./assets/screenshots/9_en.jpg)

### Features
- Dashboard: Display key monitoring metrics
- Alert List: Show latest alert information
- Data Charts: Visualize monitoring data
- Settings Center: Personalization options

### Interface language

The extension follows the browser interface language automatically. Chinese locales use the Simplified Chinese catalog, and English locales use the English catalog. If the browser interface language is unsupported, the extension tries the browser’s preferred languages in order and falls back to English. Reopen the extension page after changing the browser language.

To add a language, register a catalog using the existing keys in `js/core/locales.js` (for example, `fr` or `pt-BR`) and add the extension description and toolbar tooltip in `_locales/<locale>/messages.json`. Missing interface strings fall back to English individually.

### Automated packaging and releases

Every push to `main` runs the tests and uploads `zabbix_browser_addons-v<version>.zip` to the workflow run's Artifacts. The version comes from `manifest.json`. When it increases compared with the previous `main` revision, the workflow also attaches the ZIP to the corresponding GitHub Release.

## Project Structure
