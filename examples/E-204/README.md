# E-204 · Can you spot the missing rate?

Both Level 02 lighting plans show 24 fittings. Find the two substitutions and use the sample bill of quantities (BOQ) to identify which one still needs a price. The plans, rates in INR and estimate are fictional.

1. In Readline Review, open `E-204-A.pdf` as the previous drawing and `E-204-B.pdf` as the revised drawing. Check that both sheets read **E-204**.
2. Compare the full sheet with **Auto** alignment, **High** detail, sensitivity **6** and the colour filter off. The offline test also produced three regions at **Standard** detail.
3. Read the point number beside each changed symbol. Check the fitting schedule on the right of the plan. Mark the first substitution **Confirmed**. In **Estimate → Check BOQ → Open CSV**, choose `E-204-BOQ.csv`. Check that the selected columns are **Estimate reference** and **Rev B unit rate (INR)**.
4. Mark both substitutions **Confirmed** and assign issue ID `LT-01`. Search for **201.1** and choose **Link as priced** on `Lighting / 24`. Select and confirm **206.4**, reopen **Check BOQ**, filter **Blank rates only** and choose **Link as pending** on `Lighting / 25`. Mark the revision letter **Noise**.
5. Choose **Next pricing gap**. You should return to **206.4**. Its rate and amount are blank. Leave it pending until the suspension allowance is checked.

**Check your work** with `E-204-Estimate-Key.pdf`. The expected result is one grouped issue, two confirmed substitutions, one noise flag and one open pricing gap. The app compares visible marks. The estimator identifies the fittings and checks the prices.

**Resume later** with **Save notes**. Keep the unencrypted JSON and both PDFs. Repeat the same comparison with the same detail setting, then choose **Restore notes** and select the JSON.
