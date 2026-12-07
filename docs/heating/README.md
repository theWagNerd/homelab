# Heating

| File | Contents |
|---|---|
| `Hive_TRV_Zigbee_variables.docx` | Zigbee2MQTT variables for the Hive UK7004240 TRVs (firmware 570), their applicability, and test findings. Revision history is on page 1. |
| `build_hive_trv_variables.js` | Script that generates the document. Edit the table rows, findings and history sheet here, then rebuild. |

## Rebuilding the document

Requires Node.js and the `docx` package.

```sh
npm install docx
node build_hive_trv_variables.js   # writes Hive_TRV_Zigbee_variables.docx to the current folder
```

When issuing a new revision, update `REV`, `REV_DATE` and the history sheet rows in the script.
