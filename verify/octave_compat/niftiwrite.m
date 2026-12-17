function niftiwrite(V, fileName, varargin)
% Octave compatibility shim: store the volume in an Octave/MATLAB v7 file
% next to the requested NIfTI name instead of writing NIfTI.
save('-v7', [fileName '.mat'], 'V');
end
