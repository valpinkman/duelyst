pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 41-RegistrationShell-invalid.dom | 1.149 % | 0.000 % | 0.050 % | FAIL |
| 41-RegistrationShell-invalid | 1.128 % | 0.000 % | 0.500 % | FAIL |
